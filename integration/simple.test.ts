import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Deferred, Effect, type Scope } from "effect";
import { OpenCode } from "@opencode/sdk/effect";
import { Agent, Model, Provider } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import type { Session } from "@opencode/schema/session";
import { buildPlugin } from "../src/plugin.js";
import { fixtureResponse } from "./responses.js";

const execute = promisify(execFile);
const { NODE_TEST_CONTEXT: _testContext, ...childEnvironment } = process.env;
const read = (path: string) => Effect.promise(() => readFile(path, "utf8"));
const fixed = "export const total = (price, discount, tax) => price * (1 - discount) * (1 + tax);\n";
const broken = "export const total = (price, discount, tax) => price * (1 + tax) - discount;\n";
const checks = 'import test from "node:test"; import assert from "node:assert/strict"; import { total } from "./invoice.mjs"; test("discount before tax", () => assert.equal(total(100, 0.1, 0.2), 108));\n';
const task = { task: "Fix total: discount is a fraction and applies before tax. Preserve other files.",
  files: ["invoice.mjs"], checks: ["node --test invoice.test.mjs"] };
const model = { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") };
function response(index: number, call?: { name: string; arguments: unknown }) {
  return fixtureResponse(index, call
    ? { id: `fc_${index}`, type: "function_call", call_id: `call_${index}`, name: call.name,
      arguments: JSON.stringify(call.arguments), status: "completed" }
    : { id: `msg_${index}`, type: "message", role: "assistant", status: "completed",
      content: [{ type: "output_text", text: "Complete.", annotations: [] }] }, !!call);
}
async function fixture(fetch: (body: any, request: Request) => Promise<Response>) {
  const root = await mkdtemp("/tmp/opencode/rings-simple-");
  const directory = join(root, "project");
  const config = join(root, "config");
  await mkdir(directory); await mkdir(config);
  await writeFile(join(directory, "invoice.mjs"), broken);
  await writeFile(join(directory, "invoice.test.mjs"), checks);
  await writeFile(join(directory, "user-notes.txt"), "Keep this user work.\n");
  const host = OpenCode.create<never>({
    app: { version: "2.3.0" }, database: { path: join(root, "opencode.db") },
    config: { directory: config, project: false, claude: false, content: JSON.stringify({
      providers: { fixture: {
        package: "@opencode/ai/providers/openai-compatible/responses",
        settings: { baseURL: "http://fixture.invalid/v1", apiKey: "local-fixture", transport: "http" },
        models: { fixture: { capabilities: { tools: true } } },
      } },
      agents: {
        "rings-one-ring": { mode: "primary", model: "fixture/fixture",
          permissions: [{ action: "*", resource: "*", effect: "allow" }] },
        "rings-worker": { mode: "subagent", model: "fixture/fixture" },
      },
    }) },
    models: { fetch: false, snapshot: false }, fs: { filewatcher: false, fff: false },
    plugins: [buildPlugin()],
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      assert.equal(new URL(request.url).hostname, "fixture.invalid");
      return fetch(await request.json(), request);
    },
  });
  return { directory, host };
}

for (const delegated of [false, true]) {
  test(`simple ordinary invoice fix: ${delegated ? "one optional worker" : "native direct work"}`, { timeout: 60000 }, async () => {
    let ownerStep = 0; let workerStep = 0; let requests = 0;
    const f = await fixture(async (body) => {
      assert.ok(++requests < 15);
      const tools = body.tools.map((tool: { name: string }) => tool.name);
      const worker = tools.includes("rings_write");
      let call;
      if (worker) {
        assert.deepEqual([...tools].sort(), ["rings_read", "rings_write"]);
        switch (++workerStep) {
          case 1: call = { name: "rings_write", arguments: { path: "user-notes.txt", content: "Forbidden" } }; break;
          case 2: call = { name: "rings_read", arguments: { path: "invoice.mjs" } }; break;
          case 3: call = { name: "rings_write", arguments: { path: "invoice.mjs", content: fixed } }; break;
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
        arguments: { path: "invoice.mjs", content: fixed } });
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
