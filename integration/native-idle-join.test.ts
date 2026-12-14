import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { DateTime, Deferred, Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { busy } from "../src/native-lifecycle.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("native rework positively joins a fenced idle reporter with a stale busy projection", { timeout: 30000 }, async () => {
  let store!: Store, calls = 0, started = false, repair = false, attempted = false, workerRequests = 0;
  const blocked = Deferred.makeUnsafe<void>(), reported = Deferred.makeUnsafe<void>();
  const f = await fixture(async body => {
    assert.ok(++calls < 60, "bounded native join fixture");
    const call = (name: string, args: unknown) => response(calls, { name, arguments: args });
    if (body.model === "ash-nazg") {
      if (!started) { started = true; return call("rings_start", { interpretation: "Controlled native reconciliation", constraints: "No artifact writes or external effects", acceptance: "Same assignment and reporter reworked only after positive native quiescence" }); }
      return response(calls);
    }
    const w = store?.list()[0]; if (!w) return response(calls);
    const task = Object.values(w.assignments)[0];
    if (body.model === "rings-game-master") {
      if (!Object.values(w.reviews).some(r => r.milestone === "plan")) return call("rings_plan", { milestone: "plan", artifact: "join-plan", question: "Controlled native stale-projection fixture; no product completion claim" });
      if (!task) return call("rings_assign", { role: "worker", objective: "Controlled receipt fixture", boundaries: "No artifact writes", acceptance: "Current native result", dependencies: [], writes: [] });
      if (task.state === "blocked") {
        Effect.runSync(Deferred.succeed(blocked, undefined));
        if (repair && !attempted) { attempted = true; return call("rings_rework", { assignment: task.id, text: "Fresh result-only rework. Record your actual current native turn as a controlled fixture check and submit its passing evidence. No artifact or product claim.", writes: [] }); }
      }
      if (repair && task.state === "reported") Effect.runSync(Deferred.succeed(reported, undefined));
      return response(calls);
    }
    if (body.model === "rings-worker") {
      workerRequests++;
      if (task?.state !== "running") return response(calls);
      if (!repair) return response(calls, { text: "Controlled idle outcome without a typed result." });
      const proof = Object.values(w.evidence).find(e => e.reporter === task!.actor);
      if (!proof) return call("rings_evidence", { artifact: "Controlled native reporter turn", identity: "native-reporter-scope-2", method: "Scripted provider observed this post-rework native invocation", result: "pass", behavior: "The existing native reporter executed its newly authorized result-only scope", limits: "No product behavior, file write or semantic-model claim" });
      return call("rings_result", { assignment: task!.id, report: "Controlled current native receipt submitted", evidence: [proof.id] });
    }
    const perspective = body.model?.replace("rings-", ""), review = Object.values(w.reviews).find(r => r.perspective === perspective && r.state === "pending");
    return review ? call("rings_review_result", { review: review.id, response: "Controlled lifecycle fixture; no product or human approval claim" }) : response(calls);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Exercise controlled native receipt reconciliation only; no artifact writes." });
    yield* Deferred.await(blocked).pipe(Effect.timeout("8 seconds"));
    let w = store.list()[0]!, task = Object.values(w.assignments)[0]!;
    const workerID = Session.ID.make(w.actors[task.actor]!.sessionID!), gmID = Session.ID.make(w.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("3 seconds"));
    yield* host.session.wait({ sessionID: gmID }).pipe(Effect.timeout("3 seconds"));
    const beforeRequests = workerRequests;
    // This is a new controlled synthetic observation, not a replay of creation.
    // The existing blocked actor's context fence prevents model/tool execution.
    yield* host.session.synthetic({ sessionID: workerID, id: SessionMessage.ID.create(), text: "Controlled fenced context observation", metadata: { test: "stale-native-projection" }, delivery: "queue", resume: true });
    yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("3 seconds"));
    const stale = yield* host.session.get({ sessionID: workerID });
    assert.equal(workerRequests, beforeRequests, "fenced observation must not request inference");
    assert.equal(busy(stale, DateTime.toEpochMillis), true, "baseline native bug must actually be exercised");
    repair = true;
    yield* host.session.synthetic({ sessionID: gmID, id: SessionMessage.ID.create(), text: "Perform the authorized current result-only rework; never replay native creation", metadata: { test: "positive-native-join" }, delivery: "queue", resume: true });
    yield* Deferred.await(reported).pipe(Effect.timeout("8 seconds"));
    yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("3 seconds"));
    w = store.list()[0]!; task = Object.values(w.assignments)[0]!;
    assert.ok(attempted); assert.equal(task.scopeVersion, 2); assert.equal(task.state, "reported");
    assert.equal(w.actors[task.actor]!.sessionID, workerID); assert.equal(Object.keys(w.assignments).length, 1);
    assert.ok(workerRequests > beforeRequests); assert.deepEqual(store.replay(w.id), w);
    console.log(JSON.stringify({ contract: "native-rework-idle-join", staleBusyProjectionReproduced: true, sameReporter: true, scopeVersion: task.scopeVersion, calls, limits: "Actual native coordinator and context fence; scripted model, no product/device/approval claim" }));
  }))); } finally { store.close(); }
});
