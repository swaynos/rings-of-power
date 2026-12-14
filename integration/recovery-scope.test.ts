import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { requirementState } from "../src/goals.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("native recovery tools bind current candidate and progress purpose while preserving same-purpose supplemental corrections", { timeout: 20000 }, async () => {
  let calls = 0, turns = 0, store!: Store, staleBlocked = false, purposeBlocked = false, supplementalLinked = false;
  let failed = "", supplementalFailed = "", objectiveEpisode = "", assessmentEpisode = "";
  const f = await fixture(async body => {
    assert.ok(++calls < 24, "Controlled native regression must remain bounded");
    if (body.model !== "rings-game-master") return response(calls);
    turns++;
    const w = store.list()[0]!, actual = JSON.stringify(body);
    const call = (name: string, args: unknown) => response(calls, { name, arguments: args });
    const evidence = (key: string) => Object.values(w.evidence).find(e => e.artifact === key)!;
    const observation = (artifact: string, purpose: "behavior" | "assessment", candidate: string, claims?: unknown[]) =>
      call("rings_evidence", { artifact, identity: candidate, method: "Controlled native API regression; no real product inference", result: "pass", behavior: "Actual recorded fixture observation", limits: "Synthetic provider transport only", claims: claims ?? [{ requirement: "objective", version: 1, candidate, purpose }] });
    if (turns === 1) return observation("stale-proof", "behavior", "product-v1");
    if (turns === 2) return call("rings_goal_recovery", { action: "finish", episode: objectiveEpisode, evidence: [evidence("stale-proof").id], progress: true, rationale: "Controlled stale-scope refusal probe" });
    if (turns === 3) {
      staleBlocked = actual.includes("current candidate product-v2") && w.goal!.recoveries[objectiveEpisode]!.state === "running";
      return observation("assessment-not-behavior-proof", "assessment", "product-v2");
    }
    if (turns === 4) return call("rings_goal_recovery", { action: "finish", episode: objectiveEpisode, evidence: [evidence("assessment-not-behavior-proof").id], progress: true, rationale: "Controlled purpose-mismatch refusal probe" });
    if (turns === 5) {
      purposeBlocked = actual.includes("purpose behavior") && w.goal!.recoveries[objectiveEpisode]!.state === "running";
      return observation("correct-scope-proof", "behavior", "product-v2", [
        { requirement: "objective", version: 1, candidate: "product-v2", purpose: "behavior", resolves: [failed] },
        { requirement: "gate-report", version: 1, candidate: "product-v2", purpose: "behavior", resolves: [supplementalFailed] },
      ]);
    }
    if (turns === 6) {
      supplementalLinked = !!evidence("correct-scope-proof") && requirementState(w, "gate-report").state === "recovering";
      return observation("accurate-separate-assessment", "assessment", "product-v2", [{ requirement: "gate-report", version: 1, candidate: "product-v2", purpose: "assessment" }]);
    }
    if (turns === 7) return call("rings_goal_recovery", { action: "finish", episode: objectiveEpisode, evidence: [evidence("correct-scope-proof").id], progress: true, rationale: "Fresh exact current behavior resolves its baseline negative" });
    if (turns === 8) return call("rings_goal_recovery", { action: "finish", episode: assessmentEpisode, evidence: [evidence("accurate-separate-assessment").id], progress: true, rationale: "Fresh accurate assessment, separate from corrected subject behavior" });
    return response(calls, { text: "Controlled native scope checks complete; no product or real-model delivery is claimed." });
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const gm = yield* host.session.create({ parentID: root.id, agent: "rings-game-master" as typeof ownerAgent, model: roleModel("rings-game-master"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const e = new Engine(store), w = e.start(root.id, f.directory, { source: "controlled-native-source", text: "Verify native evidence-scope guards", interpretation: "Native wiring regression only", constraints: "No external inference or real product operation", acceptance: "Current-candidate and purpose guards hold" }, "seed");
    e.bind(w.id, Object.keys(w.dispatches)[0]!, gm.id); e.transitionDispatch(w.id, Object.keys(w.dispatches)[0]!, "started");
    e.plan(w.id, gm.id, "plan", "plan", "controlled-scope-plan", "Observe exact native tool outcomes without criterion changes");
    for (const d of Object.values(store.get(w.id)!.dispatches).filter(d => d.actor !== "gm")) {
      const child = yield* host.session.create({ parentID: gm.id, agent: ("rings-" + d.actor) as typeof ownerAgent, model: roleModel("rings-" + d.actor), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      e.bind(w.id, d.id, child.id); e.transitionDispatch(w.id, d.id, "started"); e.reviewResult(w.id, child.id, "seed-review:" + d.actor, d.reference!, "Controlled already-completed review");
    }
    e.goalRequirement(w.id, gm.id, "gate-report", { key: "gate-report", text: "Accurately assess the actual check result", criterion: "Supported assessment, even when the subject fails", purpose: "assessment", required: true, dependencies: [] });
    e.goalCandidate(w.id, gm.id, "baseline", "product-v1", "Actual controlled baseline");
    for (const requirement of ["objective", "gate-report"]) {
      e.evidence(w.id, gm.id, "baseline:" + requirement, { artifact: "baseline:" + requirement, identity: "product-v1", method: "Seeded native regression observation", result: "fail", behavior: "Controlled subject failure", limits: "No actual product failure is claimed", claims: [{ requirement, version: 1, candidate: "product-v1", purpose: "behavior" }] });
      const id = Object.values(store.get(w.id)!.evidence).at(-1)!.id;
      if (requirement === "objective") failed = id; else supplementalFailed = id;
      e.goalRecovery(w.id, gm.id, "begin:" + requirement, { action: "begin", requirement, classification: "measurement", hypothesis: "Distinguish observation and required outcome scope", change: "Make bounded native tool probes", expected: "Correctly bound evidence with preserved baseline" });
      const episode = Object.keys(store.get(w.id)!.goal!.recoveries).at(-1)!;
      if (requirement === "objective") objectiveEpisode = episode; else assessmentEpisode = episode;
    }
    e.goalCandidate(w.id, gm.id, "successor", "product-v2", "Controlled successor; never relabel the baseline");
    yield* host.session.prompt({ sessionID: gm.id, text: "Run the controlled native scope probes; no actual product operation is authorized or claimed." });
    yield* host.session.wait({ sessionID: gm.id }).pipe(Effect.timeout("10 seconds"));
    const final = store.get(w.id)!;
    assert.ok(staleBlocked && purposeBlocked && supplementalLinked, JSON.stringify({ staleBlocked, purposeBlocked, supplementalLinked, turns }));
    assert.equal(final.goal!.recoveries[objectiveEpisode]!.state, "finished");
    assert.equal(final.goal!.recoveries[assessmentEpisode]!.state, "finished");
    assert.equal(final.evidence[failed]!.result, "fail"); assert.equal(final.evidence[supplementalFailed]!.result, "fail");
    assert.equal(requirementState(final, "objective").state, "satisfied"); assert.equal(requirementState(final, "gate-report").state, "satisfied");
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    for (const actor of Object.values(store.get(w.id)!.actors)) if (actor.sessionID) yield* host.session.wait({ sessionID: Session.ID.make(actor.sessionID) }).pipe(Effect.timeout("3 seconds"));
    assert.equal((yield* host.experimental.job.list()).filter((j: { status: string }) => j.status === "running").length, 0);
    console.log(JSON.stringify({ contract: "native-recovery-evidence-scope", staleCandidateRejected: staleBlocked, wrongPurposeProgressRejected: purposeBlocked, supplementalSamePurposeResolved: supplementalLinked, negativeHistoryPreserved: true, externalInferenceRequests: 0, liveMutation: false }));
  }))); } finally { store.close(); }
});
