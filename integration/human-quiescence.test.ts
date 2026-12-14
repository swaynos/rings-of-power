import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { DateTime, Deferred, Effect, Exit, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { busy } from "../src/native-lifecycle.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

for (const command of ["rings-recover", "rings-upgrade", "rings-goal-reconcile"] as const) {
  test(`native ${command} positively joins a fenced stale-busy GM and preserves the human Stop boundary`, { timeout: 20000 }, async () => {
    let requests = 0, gmRequests = 0, started = false;
    const ready = Deferred.makeUnsafe<void>();
    const f = await fixture(async body => {
      const n = ++requests;
      if (body.model === "ash-nazg" && !started) {
        started = true;
        return response(n, { name: "rings_start", arguments: { interpretation: "Original controlled human goal", constraints: "No product writes or approval", acceptance: "Original behavior actually holds" } });
      }
      if (body.model === "rings-game-master") { gmRequests++; Effect.runSync(Deferred.succeed(ready, undefined)); }
      return response(n);
    });
    const store = new Store(join(f.root, "council.sqlite"));
    try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.prompt({ sessionID: root.id, text: "Controlled original human goal. No product changes or approval." });
      yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
      const engine = new Engine(store), w = store.list()[0]!;
      const gm = yield* host.session.get({ sessionID: Session.ID.make(w.actors.gm!.sessionID!) });
      yield* host.session.wait({ sessionID: gm.id }).pipe(Effect.timeout("3 seconds"));
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("3 seconds"));
      if (command === "rings-goal-reconcile") engine.goalWait(w.id, gm.id, "seed-unknown-wait", { action: "wait", requirement: "objective", kind: "unknown", owner: "fixture operator", condition: "Exact native effects inspected and settled", reason: "Controlled private unknown-effect fixture" });
      store.change(w.id, "seed-historical-human-boundary", state => {
        for (const d of Object.values(state!.dispatches)) d.state = "cancelled";
        state!.background = {}; state!.cancellations = {};
        for (const m of Object.values(state!.messages)) m.state = "cancelled";
        state!.state = command === "rings-recover" ? "closed" : "stopped";
        if (command !== "rings-goal-reconcile") delete state!.goal;
        if (command === "rings-upgrade") delete state!.coordination;
        if (command === "rings-recover") state!.acceptedArtifact = "historical-blocked-report";
        return state!;
      });
      const nativeCount = gmRequests;
      yield* host.session.synthetic({ sessionID: gm.id, id: SessionMessage.ID.create(), text: "Controlled fenced observation reproducing the native stale busy projection", metadata: { test: "human-command-stale-busy" }, delivery: "queue", resume: true });
      yield* host.session.wait({ sessionID: gm.id }).pipe(Effect.timeout("3 seconds"));
      const stale = yield* host.session.get({ sessionID: gm.id });
      assert.equal(gmRequests, nativeCount, "The fenced observation must not request inference");
      assert.equal(busy(stale, DateTime.toEpochMillis), true, "The actual stale native projection must be reproduced");
      const before = store.get(w.id)!, history = store.events(w.id), count = requests;
      const text = command === "rings-goal-reconcile" ? JSON.stringify({ requirement: "objective", reason: "Controlled operator verified settled native effects; no replay or resume" }) : "Explicit controlled original-human recovery; preserve history and leave stopped";
      console.log(JSON.stringify({ contract: "native-human-command-before", command, nativeBusy: busy(stale, DateTime.toEpochMillis), workflowState: before.state }));
      const outcome = yield* host.session.command({ sessionID: root.id, name: command, text }).pipe(Effect.timeout("5 seconds"), Effect.exit);
      const nativeReceipt = yield* host.session.get({ sessionID: root.id });
      const receipt = nativeReceipt.metadata?.commandOutcome;
      console.log(JSON.stringify({ contract: "native-human-command-receipt", command, receipt }));
      assert.equal(Exit.isSuccess(outcome), true, JSON.stringify(receipt));
      const after = store.get(w.id)!;
      assert.equal(after.state, "stopped");
      assert.equal(requests, count, "Human recovery must never wake a model");
      assert.deepEqual(after.actors, before.actors);
      assert.deepEqual(after.objectives.slice(0, before.objectives.length), before.objectives);
      if (command === "rings-recover") assert.deepEqual(after.objectives.at(-1), { ...before.objectives.at(-1), revision: before.objectives.at(-1)!.revision + 1 });
      else assert.deepEqual(after.objectives, before.objectives);
      assert.deepEqual(after.humanInputs, before.humanInputs);
      assert.deepEqual(store.events(w.id).slice(0, history.length), history);
      assert.deepEqual(store.replay(w.id), after);
      if (command === "rings-recover") {
        assert.equal(after.goal!.closures[0]!.artifact, "historical-blocked-report");
        assert.deepEqual(after.coordination, before.coordination);
      } else if (command === "rings-upgrade") {
        assert.ok(after.goal && after.coordination);
      } else {
        assert.equal(after.goal!.waits.objective, undefined);
      }
      const unchanged = yield* host.session.get({ sessionID: gm.id });
      assert.equal(DateTime.toEpochMillis(unchanged.time.busy!), DateTime.toEpochMillis(stale.time.busy!));
      assert.equal(unchanged.time.idle && DateTime.toEpochMillis(unchanged.time.idle), stale.time.idle && DateTime.toEpochMillis(stale.time.idle));
      console.log(JSON.stringify({ contract: "native-human-quiescence", command, staleBusyReproduced: true, state: after.state, historyPrefixPreserved: true, nativeTimestampsUnchanged: true, extraModelRequests: requests - count, limits: "Actual private native sessions and command; no live UAP operation, product approval or resume" }));
    }))); } finally { store.close(); }
  });
}
