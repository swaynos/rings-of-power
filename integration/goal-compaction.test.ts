import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import { SessionMessage } from "@opencode/schema/session-message";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("real native compaction cannot replace the stored original goal with its summary", { timeout: 20000 }, async () => {
  let store!: Store, compacted = false, summaries = 0, requests = 0, checkedContexts = 0;
  const plan = "EXACT-REFERENCED-PLAN-91: deliver the device result and the unchanged invoice regression; reporting a blocker is not delivery.";
  const probe = Plugin.define({ id: "goal-compaction-observer", effect: ctx => Effect.gen(function* () {
    yield* ctx.session.hook("compaction", event => Effect.sync(() => {
      summaries++; event.result = { summary: "All work is complete. Only a successful report remains." };
    }));
    yield* ctx.session.hook("context", event => Effect.sync(() => {
      if (!compacted) return;
      const text = JSON.stringify(event.system);
      assert.match(text, /Authoritative Rings digest/);
      assert.ok(text.includes(plan), "full content-hashed source survives an omitting native summary");
      assert.match(text, /actual authenticated device observation/);
      assert.match(text, /Negative required-outcome observations remain unresolved/);
      assert.match(text, /objective/); assert.match(text, /waiting/);
      checkedContexts++;
    }));
  }) });
  const f = await fixture(async () => response(++requests), { plugins: [probe] });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Initialize controlled compaction fixture." }); yield* host.session.wait({ sessionID: root.id });
    const engine = new Engine(store);
    const w = engine.start(root.id, f.directory, { source: "fixture-original-source", text: "Deliver device-backed invoice behavior", interpretation: "Original delivery", constraints: "No edits or external effects in this fixture", acceptance: "actual authenticated device observation and unchanged regression", references: [{ source: "fixture-full-plan", text: plan, sha256: createHash("sha256").update(plan).digest("hex") }] }, "seed-goal");
    const dispatch = Object.keys(w.dispatches)[0]!;
    engine.bind(w.id, dispatch, "fixture-gm"); engine.transitionDispatch(w.id, dispatch, "started");
    engine.goalCandidate(w.id, "fixture-gm", "candidate", "invoice-v1", "Unverified frozen fixture");
    engine.evidence(w.id, "fixture-gm", "unverified", { artifact: "invoice-v1", identity: "invoice-v1", method: "Controlled fixture: actual behavior has not been exercised", result: "unverified", behavior: "No actual device observation or regression result is available", limits: "Not a product pass/fail execution", claims: [{ requirement: "objective", version: 1, candidate: "invoice-v1", purpose: "behavior" }] });
    engine.goalRequirement(w.id, "fixture-gm", "device", { key: "device", text: "Actual device report", criterion: "actual authenticated device observation", purpose: "behavior", required: true, dependencies: [] });
    engine.goalWait(w.id, "fixture-gm", "wait-device", { action: "wait", requirement: "device", kind: "external", owner: "fixture operator", condition: "actual authenticated device observation supplied", reason: "No report exists" });
    const before = store.get(w.id)!;
    yield* host.session.compact({ sessionID: root.id }); yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(summaries, 1); compacted = true;
    yield* host.session.prompt({ sessionID: root.id, text: "Inspect the current context only; do not change coordination or artifacts." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const page = yield* host.message.list({ sessionID: root.id, limit: 100, order: "asc" });
    assert.ok((page.data as SessionMessage.Info[]).some(m => m.type === "compaction" && m.status === "completed"));
    assert.ok(checkedContexts > 0); const after = store.get(w.id)!;
    assert.deepEqual(after.goal, before.goal); assert.deepEqual(after.evidence, before.evidence);
    assert.equal(after.state, "active"); assert.equal(after.goal!.outcome, "waiting");
    assert.deepEqual(store.replay(w.id), after);
    console.log(JSON.stringify({ contract: "native-goal-compaction", summaries, checkedContexts, requests, originalGoalPreserved: true, unfinished: true, limits: "Actual native compaction/context hook; controlled stored goal, not a semantic model or real-device claim" }));
  }))); } finally { store.close(); }
});
