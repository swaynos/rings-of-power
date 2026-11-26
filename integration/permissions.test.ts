import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, Stream, type Scope } from "effect";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import { Plugin } from "@opencode/plugin/effect";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, model, ownerAgent, response, task, broken, fixed } from "./fixture.js";

for (const decision of ["once", "reject", "feedback", "stop", "deny"] as const) {
  test(`delegation permission: ${decision} before worker creation`, { timeout: 30000 }, async () => {
    let requests = 0;
    const f = await fixture(async () => response(++requests, requests === 1
      ? { name: "rings_delegate", arguments: task } : undefined), {
      permissions: [{ action: "rings_delegate", resource: "rings-worker", effect: decision === "deny" ? "deny" : "ask" }],
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const owner = yield* host.session.create({
        title: "Permission fixture", agent: ownerAgent, model, location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
      });
      const ready = Deferred.makeUnsafe<void>();
      let approvals = 0;
      yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function*() {
        if (event.type === "server.connected") yield* Deferred.succeed(ready, undefined);
        if (event.type !== "permission.asked") return;
        assert.equal(event.data.action, "rings_delegate");
        assert.deepEqual(event.data.resources, ["rings-worker"]);
        assert.ok(event.data.source?.id);
        approvals++;
        const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
        assert.equal(sessions.data.filter((session: Session.Info) => session.metadata?.ringsWorker).length, 0);
        if (decision === "stop") {
          yield* host.session.interrupt({ sessionID: owner.id, resume: false });
        } else {
          yield* host.permission.reply({
            sessionID: owner.id, requestID: event.data.id,
            decision: decision === "once" ? "once" : "reject",
            ...decision === "feedback" ? { message: "Keep this task local" } : {},
          });
        }
      })), Effect.forkScoped);
      yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
      yield* host.session.prompt({ sessionID: owner.id, text: "Try one delegation." });
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
      const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
      assert.equal(sessions.data.filter((session: Session.Info) => session.metadata?.ringsWorker).length, decision === "once" ? 1 : 0);
      assert.equal(approvals, decision === "deny" ? 0 : 1);
      if (decision === "feedback") {
        const history = JSON.stringify(yield* host.session.context({ sessionID: owner.id }));
        assert.match(history, /Keep this task local/);
      }
      if (decision === "stop") assert.equal((yield* host.session.get({ sessionID: owner.id })).outcome, "interrupted");
      if (decision === "reject" || decision === "stop") assert.equal(requests, 1, "Plain rejection must end the step");
    })));
  });
}

test("delegation cannot bypass its caller's native edit deny", { timeout: 30000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => response(++requests, requests === 1
    ? { name: "rings_delegate", arguments: task } : undefined), {
    permissions: [{ action: "edit", resource: "invoice.mjs", effect: "deny" }],
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      title: "Denied edit fixture", agent: ownerAgent, model, location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Attempt a forbidden delegation." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    assert.equal(sessions.data.filter((session: Session.Info) => session.metadata?.ringsWorker).length, 0);
  })));
});

test("worker custom writes enforce native edit policy and preserve its denial reason", { timeout: 30000 }, async () => {
  let requests = 0; let ownerStep = 0; let workerStep = 0; let nativeChecks = 0;
  const f = await fixture(async (body) => {
    const worker = body.tools.some((tool: { name: string }) => tool.name === "rings_write");
    const step = worker ? ++workerStep : ++ownerStep;
    return response(++requests, step !== 1 ? undefined : worker
      ? { name: "rings_write", arguments: { path: "invoice.mjs", content: fixed,
        expectedRevision: createHash("sha256").update(broken).digest("hex") } }
      : { name: "rings_delegate", arguments: task });
  }, {
    plugins: [Plugin.define({
      id: "test-native-file-policy",
      effect: (ctx) => ctx.permission.hook("evaluate", (event) => Effect.sync(() => {
        if (event.agent === "rings-worker" && event.action === "edit") {
          nativeChecks++;
          assert.deepEqual(event.resources, ["invoice.mjs"]);
          event.effect = "deny";
          event.message = "Native edit policy blocks this worker";
        }
      })).pipe(Effect.asVoid),
    })],
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      title: "Native file policy fixture", agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Attempt one worker write." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const child = sessions.data.find((session: Session.Info) => session.metadata?.ringsWorker);
    assert.ok(child);
    const history = JSON.stringify(yield* host.session.context({ sessionID: child.id }));
    assert.match(history, /Native edit policy blocks this worker/);
    assert.equal(nativeChecks, 1);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), broken);
  })));
});
