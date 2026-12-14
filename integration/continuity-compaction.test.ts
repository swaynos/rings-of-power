import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import { Plugin as NativeGoalPlugin } from "@opencode/core/plugin/goal";
import { Session } from "@opencode/schema/session";
import { Goal as NativeGoal } from "@opencode/schema/goal";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("accepted plan written after council startup survives native compaction and SDK scope reload before delivery activation", { timeout: 20000 }, async () => {
  const marker = "FULL_POST_START_ACCEPTED_PLAN_MUST_SURVIVE_17";
  const fullPlan = `Complete accepted plan ${marker}: serve the retained candidate before redesign; use a Wizard to distinguish a measurement defect from a product defect; preserve Comprehension-blocking defects, prior failures and native permissions; verify the actual original UI and independent review. Never ask the human to paste this plan again.`;
  let phase: "plan" | "delivery" = "plan", requests = 0, turns = 0, gmSawPlan = false;
  const done = Deferred.makeUnsafe<void>();
  const lossy = Plugin.define({ id: "private-lossy-compaction-regression", effect: ctx => ctx.session.hook("compaction", event => Effect.sync(() => {
    event.result = { summary: "Private deliberately lossy summary. A planning assessment completed, but its detailed plan is not repeated here." };
  })).pipe(Effect.asVoid, Effect.orDie) });
  const f = await fixture(async body => {
    assert.ok(++requests < 25, "Compaction continuity must stay bounded");
    if (body.messages?.some((m: any) => JSON.stringify(m).includes("Stop acting as the assistant"))) return response(requests, { text: '{"verdict":"paused","reason":"Controlled cleanup"}' });
    if (phase === "plan") return response(requests, { text: fullPlan });
    if (body.model === "ash-nazg") {
      if (++turns === 1) return response(requests, { name: "rings_handoff", arguments: { kind: "delivery", interpretation: "Deliver from the complete retained plan", constraints: "Preserve the settled criterion, history and native permissions", acceptance: "Verified working original UI; neither a plan nor report substitutes" } });
      Effect.runSync(Deferred.succeed(done, undefined));
    }
    if (body.model === "rings-game-master") gmSawPlan ||= JSON.stringify(body).includes(fullPlan);
    return response(requests);
  }, { plugins: [NativeGoalPlugin, lossy] });
  const store = new Store(join(f.root, "council.sqlite"));
  let rootID!: string, oldID!: string;
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) }); rootID = root.id;
      const request = "Assess and provide a full plan only; no delivery is authorized by this planning request.";
      const engine = new Engine(store), old = engine.start(root.id, f.directory, { kind: "assessment", source: "private-planning-source-before-native-output", text: request, interpretation: "Legitimate plan-only assessment", constraints: "No implementation under this planning-only request", acceptance: "Full accurate plan", references: [] }, "private-planning-start"); oldID = old.id;
      yield* host.session.prompt({ sessionID: root.id, text: request });
      yield* host.session.wait({ sessionID: root.id });
      const source = (yield* host.session.context({ sessionID: root.id })).find((m: any) => m.type === "user")!;
      engine.classifyHuman(old.id, root.id, "private-planning-conversation", source.id, "conversation", []);
      store.change(old.id, "private-planning-closure", w => { w!.state = "closed"; w!.acceptedArtifact = "accepted-post-start-plan-r1"; w!.goal!.outcome = "succeeded"; for (const d of Object.values(w!.dispatches)) d.state = "cancelled"; return w!; });
      assert.ok(!JSON.stringify(store.get(old.id)).includes(marker), "The fixture must not pre-seed the plan in council references");
      assert.ok(JSON.stringify(yield* host.session.context({ sessionID: root.id })).includes(marker));
      yield* host.session.compact({ sessionID: root.id });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("3 seconds"));
      assert.ok(!JSON.stringify(yield* host.session.context({ sessionID: root.id })).includes(marker), "Actual native compaction removes the full plan from active context");
      assert.ok(JSON.stringify(yield* host.message.list({ sessionID: root.id, order: "asc", limit: 100 })).includes(marker), "The archived original remains historical evidence");
    })));
    // A genuinely new plugin/SDK scope: in-memory model context is not proof
    // of durable retained-plan transfer.
    phase = "delivery";
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host, sid = Session.ID.make(rootID);
      yield* host.session.command({ sessionID: sid, name: "goal", text: "Deliver the retained working prototype following the complete accepted plan, settled criterion and native permissions. No human jump-start or pasted plan." });
      yield* Deferred.await(done).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: sid }).pipe(Effect.timeout("3 seconds"));
      const current = store.forSession(rootID)!;
      assert.notEqual(current.id, oldID); assert.equal(current.root, rootID);
      assert.ok(current.objectives[0]!.references!.some(r => JSON.parse(r.text).conversation.some((fragment: { text: string }) => fragment.text === fullPlan)), "Full post-start plan must survive compaction and reload in the actual handoff capsule");
      const gm = Session.ID.make(current.actors.gm!.sessionID!);
      yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("3 seconds"));
      assert.ok(gmSawPlan, "The actual native delivery executor must receive the full original plan, not only its key or a lossy summary");
      assert.equal(store.get(oldID)!.state, "closed");
      assert.equal(store.list().length, 2);
      const nativeGoal = yield* host.rpc(NativeGoal.Definition).get({ sessionID: sid }, { location: { directory: AbsolutePath.make(f.directory) } });
      if (nativeGoal?.status === "active") yield* host.session.command({ sessionID: sid, name: "goal", text: "pause" });
      yield* host.session.command({ sessionID: sid, name: "rings-stop", text: "" });
      for (const actor of Object.values(store.get(current.id)!.actors)) if (actor.sessionID) yield* host.session.wait({ sessionID: Session.ID.make(actor.sessionID) }).pipe(Effect.timeout("3 seconds"));
      console.log(JSON.stringify({ contract: "pre-handoff-compaction-and-reload", fullPlanPreseeded: false, nativeActiveContextLostPlan: true, originalPlanReceivedByNativeExecutor: gmSawPlan, authorizedGoals: 1, extraHumanPrompts: 0, planningClosurePreserved: true }));
    })));
  } finally { store.close(); }
});


test("a failed native compaction retention boundary cannot replace the original full plan", { timeout: 15000 }, async () => {
  const marker = "FULL_NATIVE_PLAN_RETAINED_WHEN_COMPACTION_HOOK_FAILS";
  let requests = 0;
  const fail = Plugin.define({ id: "controlled-compaction-retention-failure", effect: ctx =>
    ctx.session.hook("compaction", () => Effect.die(new Error("Controlled retention boundary unavailable; do not lose the original source"))).pipe(Effect.asVoid) });
  const f = await fixture(async () => response(++requests, { text: requests === 1 ? marker : "Lossy replacement must not supersede the original plan." }), { plugins: [fail] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Private source retention failure test; no goal, council, product claim or external model." });
    yield* host.session.wait({ sessionID: root.id });
    const before = yield* host.session.context({ sessionID: root.id });
    assert.ok(JSON.stringify(before).includes(marker));
    yield* host.session.compact({ sessionID: root.id }).pipe(Effect.exit);
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("3 seconds"), Effect.exit);
    const after = yield* host.session.context({ sessionID: root.id });
    assert.ok(JSON.stringify(after).includes(marker), "Failed retention must not silently compact the full source out of the active window");
    assert.equal(requests, 1, "No lossy replacement generation after a failed compaction boundary");
    console.log(JSON.stringify({ contract: "native-compaction-failure-fence", originalPlanRetained: true, replacementModelRequests: 0, nativeGoalActivated: false, liveMutation: false }));
  })));
});
