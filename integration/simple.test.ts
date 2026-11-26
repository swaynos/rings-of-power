import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Deferred, Effect, type Scope } from "effect";
import { Agent } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import type { Session } from "@opencode/schema/session";
import { broken, fixed, checks, task, model, fixture, response } from "./fixture.js";

const execute = promisify(execFile);
const { NODE_TEST_CONTEXT: _testContext, ...childEnvironment } = process.env;
const read = (path: string) => Effect.promise(() => readFile(path, "utf8"));
const expectedRevision = createHash("sha256").update(broken).digest("hex");

for (const delegated of [false, true]) {
  test(`simple ordinary invoice fix: ${delegated ? "one optional worker" : "native direct work"}`, { timeout: 60000 }, async () => {
    let ownerStep = 0; let workerStep = 0; let requests = 0;
    const f = await fixture(async (body) => {
      assert.ok(++requests < 15);
      const tools = body.tools.map((tool: { name: string }) => tool.name);
      const worker = tools.includes("rings_write");
      let call;
      if (worker) {
        assert.deepEqual([...tools].sort(), ["rings_edit", "rings_read", "rings_write"]);
        switch (++workerStep) {
          case 1: call = { name: "rings_write", arguments: { path: "user-notes.txt", content: "Forbidden", expectedRevision } }; break;
          case 2: call = { name: "rings_read", arguments: { path: "invoice.mjs" } }; break;
          case 3: call = { name: "rings_edit", arguments: { path: "invoice.mjs",
            oldString: broken.trim(), newString: fixed.trim(), expectedRevision } }; break;
        }
      } else {
        assert.ok(!tools.includes("rings_dispatch"));
        assert.ok(tools.includes("read"));
        switch (++ownerStep) {
          case 1: call = delegated ? { name: "rings_delegate", arguments: task }
            : { name: "read", arguments: { path: "invoice.mjs" } }; break;
          case 2: call = delegated ? { name: "read", arguments: { path: "invoice.mjs" } }
            : { name: "write", arguments: { path: "invoice.mjs", content: fixed } }; break;
          case 3: call = { name: "shell", arguments: { command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap invoice.test.mjs` } }; break;
        }
      }
      return response(requests, call);
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const owner = yield* host.session.create({
        title: "Fix invoice total", agent: Agent.ID.make("rings-one-ring"), model,
        location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
      });
      yield* host.session.prompt({ sessionID: owner.id, text: "Fix invoice discount and run invoice.test.mjs. Edit only invoice.mjs." });
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("25 seconds"));
      assert.equal((yield* host.session.get({ sessionID: owner.id })).outcome, "succeeded");
      assert.equal(yield* read(join(f.directory, "invoice.mjs")), fixed);
      assert.equal(yield* read(join(f.directory, "invoice.test.mjs")), checks);
      assert.equal(yield* read(join(f.directory, "user-notes.txt")), "Keep this user work.\n");
      const result = yield* Effect.promise(() => execute(process.execPath, ["--test", "--test-reporter=tap", "invoice.test.mjs"], {
        cwd: f.directory, env: childEnvironment,
      }));
      assert.match(result.stdout, /# pass 1/);
      const history = JSON.stringify(yield* host.session.context({ sessionID: owner.id }));
      assert.match(history, /# pass 1/);
      const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
      const children = sessions.data.filter((session: Session.Info) => session.metadata?.ringsWorker);
      assert.equal(children.length, delegated ? 1 : 0);
      if (delegated) {
        assert.match(history, /\\"verified\\":false/);
        assert.match(history, /\\"accepted\\":false/);
        const childHistory = JSON.stringify(yield* host.session.context({ sessionID: children[0]!.id }));
        assert.match(childHistory, /File outside worker scope/);
      }
      assert.equal(ownerStep, 4);
    })));
  });
}

test("worker reads are paged with a whole-file revision before bounded content", { timeout: 30000 }, async () => {
  let ownerStep = 0; let workerStep = 0; let requests = 0;
  const f = await fixture(async (body) => {
    const worker = body.tools.some((tool: { name: string }) => tool.name === "rings_read");
    const step = worker ? ++workerStep : ++ownerStep;
    return response(++requests, worker && step <= 2
      ? { name: "rings_read", arguments: { path: "invoice.mjs", offset: step === 1 ? 0 : 7999 } }
      : !worker && step === 1 ? { name: "rings_delegate", arguments: task } : undefined);
  });
  const content = `${"a".repeat(7999)}😀${"b".repeat(999)}`;
  await writeFile(join(f.directory, "invoice.mjs"), content);
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ title: "Paged reads fixture", agent: Agent.ID.make("rings-one-ring"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Read both pages through a worker." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const worker = sessions.data.find((session: Session.Info) => session.metadata?.ringsWorker);
    assert.ok(worker);
    const history = JSON.stringify(yield* host.session.context({ sessionID: worker.id }));
    assert.match(history, /\\"nextOffset\\":7999/);
    assert.match(history, /\\"offset\\":7999/);
    assert.doesNotMatch(history, /\\ud83d/i);
    assert.match(history, new RegExp(createHash("sha256").update(content).digest("hex")));
    assert.equal(workerStep, 3);
  })));
});

test("invalid delegation starts no worker and direct work stays available", { timeout: 60000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => {
    const calls = [
      { name: "rings_delegate", arguments: { ...task, files: ["../escape"] } },
      { name: "rings_delegate", arguments: { ...task, files: [] } },
      { name: "write", arguments: { path: "invoice.mjs", content: fixed } },
    ];
    return response(++requests, calls[requests - 1]);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ title: "Reject invalid delegation", agent: Agent.ID.make("rings-one-ring"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Exercise invalid inputs, then work directly." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("20 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    assert.equal(sessions.data.filter((session: Session.Info) => session.metadata?.ringsWorker).length, 0);
    assert.equal(yield* read(join(f.directory, "invoice.mjs")), fixed);
    assert.equal(requests, 4);
  })));
});

for (const delegated of [false, true]) {
  test(`native Stop preserves completed ${delegated ? "worker" : "direct"} edits without replay`, { timeout: 60000 }, async () => {
    const waiting = Deferred.makeUnsafe<void>();
    let requests = 0;
    let workerRequests = 0;
    let secondRequests = 0;
    const f = await fixture(async (body, request) => {
      requests++;
      const worker = body.tools.some((tool: { name: string }) => tool.name === "rings_write");
      if (JSON.stringify(body).includes("second-owner-probe")) {
        return response(requests, ++secondRequests === 1 ? { name: "rings_delegate", arguments: task } : undefined);
      }
      if (delegated && !worker) return response(requests, { name: "rings_delegate", arguments: task });
      const step = ++workerRequests;
      if (step === 1) return response(requests, { name: worker ? "rings_write" : "write",
        arguments: { path: "invoice.mjs", content: fixed, ...worker ? { expectedRevision } : {} } });
      Effect.runSync(Deferred.succeed(waiting, undefined));
      return new Promise<Response>((_, reject) => {
        if (request.signal.aborted) reject(new Error("Stopped"));
        else request.signal.addEventListener("abort", () => reject(new Error("Stopped")), { once: true });
      });
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const owner = yield* host.session.create({ title: "Stop fixture", agent: Agent.ID.make("rings-one-ring"), model,
        location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.prompt({ sessionID: owner.id, text: "Fix invoice then wait." });
      yield* Deferred.await(waiting).pipe(Effect.timeout("15 seconds"));
      if (delegated) {
        const second = yield* host.session.create({ title: "Second owner", agent: Agent.ID.make("rings-one-ring"), model,
          location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
        yield* host.session.prompt({ sessionID: second.id, text: "second-owner-probe" });
        yield* host.session.wait({ sessionID: second.id }).pipe(Effect.timeout("5 seconds"));
        const history = JSON.stringify(yield* host.session.context({ sessionID: second.id }));
        assert.match(history, /One worker is already running/);
      }
      yield* host.session.interrupt({ sessionID: owner.id, resume: false });
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
      assert.equal((yield* host.session.get({ sessionID: owner.id })).outcome, "interrupted");
      const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
      const children = sessions.data.filter((session: Session.Info) => session.metadata?.ringsWorker);
      if (delegated) {
        assert.equal(children.length, 1);
        assert.equal((yield* host.session.get({ sessionID: children[0]!.id })).outcome, "interrupted", "Child must stop with its parent");
        yield* host.session.wait({ sessionID: children[0]!.id }).pipe(Effect.timeout("10 seconds"));
        assert.equal((yield* host.session.get({ sessionID: children[0]!.id })).outcome, "interrupted");
      }
      assert.equal(yield* read(join(f.directory, "invoice.mjs")), fixed);
      assert.equal(requests, delegated ? 5 : 2);
      assert.equal(yield* read(join(f.directory, "user-notes.txt")), "Keep this user work.\n");
    })));
  });
}
