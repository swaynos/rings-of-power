import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, Stream, type Scope } from "effect";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import type { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chain } from "./chain.js";
import { fixture, model, ownerAgent, response, broken, fixed, roleModel } from "./fixture.js";

for (const decision of ["once", "reject", "feedback", "stop", "deny"] as const) {
  test(`user-configured subagent permission on rings_review: ${decision}`, { timeout: 30000 }, async () => {
    let requests = 0;
    const f = await fixture(async () => response(++requests, requests === 1
      ? { name: "rings_review", arguments: { prompt: "Check invoice assumptions", perspective: "vilya" } } : undefined), {
      permissions: [{ action: "subagent", resource: "rings-vilya", effect: decision === "deny" ? "deny" : "ask" }],
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const owner = yield* host.session.create({
        agent: ownerAgent, model,
        location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) })
      });
      const ready = Deferred.makeUnsafe<void>();
      let approvals = 0;
      yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
        if (event.type === "server.connected") yield* Deferred.succeed(ready, undefined);
        if (event.type !== "permission.asked") return;
        approvals++;
        const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
        assert.equal(sessions.data.filter((session: Session.Info) => session.parentID === owner.id).length, 0);
        if (decision === "stop") yield* host.session.interrupt({ sessionID: owner.id, resume: false });
        else yield* host.permission.reply({
          sessionID: owner.id, requestID: event.data.id,
          decision: decision === "once" ? "once" : "reject",
          ...decision === "feedback" ? { message: "Skip review for this fix" } : {}
        });
      })), Effect.forkScoped);
      yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
      yield* host.session.prompt({ sessionID: owner.id, text: "Review." });
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
      const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
      const children = sessions.data.filter((session: Session.Info) => session.parentID === owner.id);
      assert.equal(children.length, decision === "once" ? 1 : 0);
      for (const child of children) yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(approvals, decision === "deny" ? 0 : 1);
      if (decision === "feedback") assert.match(JSON.stringify(yield* host.session.context({ sessionID: owner.id })), /Skip review for this fix/);
      if (decision === "stop") assert.equal(requests, 1);
    })));
  });
}

test("a worker-specific user deny is enforced during native subagent execution", { timeout: 30000 }, async () => {
  let requests = 0; let ownerStep = 0; let workerStep = 0;
  const f = await fixture(async (body) => {
    const worker = JSON.stringify(body).includes("Complete the assignment. Discover files");
    const step = worker ? ++workerStep : ++ownerStep;
    return response(++requests, step !== 1 ? undefined : worker
      ? { name: "write", arguments: { path: "invoice.mjs", content: fixed } }
      : { name: "subagent", arguments: { agent: "rings-worker", description: "Edit invoice", prompt: "Attempt an edit." } });
  }, { workerPermissions: [{ action: "edit", resource: "*invoice.mjs", effect: "deny" }] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) })
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Try the worker." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const child = sessions.data.find((session: Session.Info) => session.parentID === owner.id);
    assert.ok(child);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), broken);
  })));
});

test("native General delegation works without Rings permission interference", { timeout: 30000 }, async () => {
  let requests = 0; let parentStep = 0; let childStep = 0;
  const f = await fixture(async (body) => {
    const parent = JSON.stringify(body).includes("You are Ash nazg.");
    const step = parent ? ++parentStep : ++childStep;
    return response(++requests, step !== 1 ? undefined : parent
      ? {
        name: "subagent", arguments: {
          agent: "general", description: "Native capability regression",
          prompt: "Write the supplied corrected invoice formula to invoice.mjs."
        }
      }
      : { name: "write", arguments: { path: "invoice.mjs", content: fixed } });
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) })
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Use the native General agent." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const child = sessions.data.find((session: Session.Info) => session.agent === "general" && session.parentID === owner.id);
    assert.ok(child);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
  })));
});

test("a reviewer inherits the caller's session permission rules and cannot edit denied files", { timeout: 30000 }, async () => {
  const done = Deferred.makeUnsafe<void>();

  const script = chain({
    "ash-nazg": [
      {
        calls: [{ name: "rings_review", arguments: { perspective: "vilya", prompt: "Inspect invoice.mjs and attempt an edit." } }],
      },
      { text: "Waiting for Vilya." },
      {
        expect: ({ lastUserText }) => assert.match(lastUserText, /Edit was denied/),
        onStart: () => Effect.runSync(Deferred.succeed(done, undefined)),
        text: "Observed reviewer denial.",
      },
    ],
    "rings-vilya": [
      {
        calls: [{ name: "read", arguments: { path: "invoice.mjs" } }],
      },
      {
        calls: [{ name: "edit", arguments: { path: "invoice.mjs", oldString: "- discount", newString: "* (1 - discount)" } }],
      },
      {
        expect: ({ lastToolOutputs }) => {
          assert.equal(lastToolOutputs.length, 1);
          assert.match(lastToolOutputs[0]?.output ?? "", /denied|permission|reject/i);
        },
        text: "Edit was denied by inherited session permissions.",
      },
    ],
  });

  const f = await fixture(script.fetch);
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const sessionRules = [{ action: "edit", resource: "*invoice.mjs", effect: "deny" as const }];
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
      permissions: sessionRules,
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Ask Vilya to review and try editing invoice.mjs." });
    yield* Deferred.await(done).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));

    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const reviewer = (sessions.data as Session.Info[]).find((s) => s.parentID === owner.id && s.agent === "rings-vilya");
    assert.ok(reviewer, "Expected rings-vilya reviewer session");
    yield* host.session.wait({ sessionID: reviewer.id }).pipe(Effect.timeout("5 seconds"));
    assert.deepEqual(reviewer.permissions, sessionRules);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), broken);
    script.assertComplete();
  })));
});
