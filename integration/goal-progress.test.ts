import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("native idle retains Sauron ownership and commissions one factual Wizard through the existing admission path", { timeout: 20000 }, async () => {
  let calls = 0, gmTurns = 0, store!: Store, wait: (sid: string) => Promise<void> = async () => {};
  const done = Deferred.makeUnsafe<void>();
  const f = await fixture(async body => {
    assert.ok(++calls < 60, "Idle progress must be bounded, not an unchecked model loop");
    const w = store?.list()[0];
    const call = (name: string, args: unknown) => response(calls, { name, arguments: args });
    if (!w) return response(calls);
    if (body.model === "rings-game-master") {
      gmTurns++;
      const diagnosis = w.goal?.diagnoses?.objective;
      if (!diagnosis) return response(calls, { text: "Controlled unsuccessful idle turn; no completion, human question or handoff is claimed." });
      const task = w.assignments[diagnosis.assignment]!;
      if (task.state === "pending") return call("rings_continue", {});
      if (task.state === "reported") {
        await wait(w.actors[task.actor]!.sessionID!);
        return call("rings_accept_assignment", { assignment: task.id });
      }
      if (task.state === "accepted" && w.concerns[diagnosis.concern]!.disposition === "unresolved")
        return call("rings_disposition", { concern: diagnosis.concern, disposition: "evidence", rationale: "Adopt the independent requirement-bound procedure diagnosis; keep the original criterion and actual product gate unfinished." });
      if (task.state === "accepted") Effect.runSync(Deferred.succeed(done, undefined));
      return response(calls);
    }
    if (body.model === "rings-wizard") {
      const task = Object.values(w.assignments).find(a => w.actors[a.actor]?.role === "wizard")!;
      const proof = Object.values(w.evidence).find(e => e.reporter === task.actor);
      if (!proof) return call("rings_evidence", { artifact: "controlled labels-off measurement fixture", identity: "retained-prototype-v1", method: "Scripted native ownership regression; not real product/model evidence", result: "pass", behavior: "The omitted distinguishing question precedes the labels reveal; measure before redesign", limits: "Native wiring test only; fresh real-model and UI verification are separate required gates", claims: [{ requirement: "objective", version: 1, candidate: "retained-prototype-v1", purpose: "assessment" }] });
      if (task.state === "running") return call("rings_result", { assignment: task.id, report: "Concrete measurement diagnosis with original criterion retained; not product delivery.", evidence: [proof.id] });
    }
    return response(calls);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    wait = sid => Effect.runPromise(host.session.wait({ sessionID: Session.ID.make(sid) }).pipe(Effect.timeout("3 seconds")));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Deliver the original working prototype; Sauron owns diagnosis and routine decisions. No manual restart or rubric question." });
    yield* host.session.wait({ sessionID: root.id });
    const engine = new Engine(store);
    const initial = engine.start(root.id, f.directory, { source: "controlled-native-source", text: "Deliver the working retained prototype", interpretation: "Original behavior, not a report", constraints: "Native fixture only; preserve negative observations", acceptance: "The original UI works" }, "seed");
    const gm = yield* host.session.create({ parentID: root.id, agent: "rings-game-master" as typeof ownerAgent, model: roleModel("rings-game-master"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    engine.bind(initial.id, Object.keys(initial.dispatches)[0]!, gm.id); engine.transitionDispatch(initial.id, Object.keys(initial.dispatches)[0]!, "started");
    engine.plan(initial.id, gm.id, "plan", "plan", "retained-plan", "Use Wizards to distinguish the product from a faulty measurement; preserve original criteria");
    for (const d of Object.values(store.get(initial.id)!.dispatches).filter(d => d.actor !== "gm")) {
      const child = yield* host.session.create({ parentID: gm.id, agent: ("rings-" + d.actor) as typeof ownerAgent, model: roleModel("rings-" + d.actor), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      engine.bind(initial.id, d.id, child.id); engine.transitionDispatch(initial.id, d.id, "started");
      engine.reviewResult(initial.id, child.id, "seed-review:" + d.actor, d.reference!, "Controlled already-completed plan review; native progress regression only");
    }
    engine.goalCandidate(initial.id, gm.id, "baseline", "retained-prototype-v1", "Retain the exact tested candidate");
    engine.evidence(initial.id, gm.id, "negative-baseline", { artifact: "controlled review procedure", identity: "retained-prototype-v1", method: "Seeded negative observation for actual native lifecycle test", result: "fail", behavior: "Existing review does not distinguish product comprehension from a procedure defect", limits: "This fixture seeds history; it does not claim a real UI observation", claims: [{ requirement: "objective", version: 1, candidate: "retained-prototype-v1", purpose: "behavior" }] });
    yield* host.session.synthetic({ sessionID: gm.id, resume: true, text: "Continue the owned original delivery. The prior failure is retained; no human input is pending." });
    yield* Deferred.await(done).pipe(Effect.timeout("12 seconds"));
    yield* host.session.wait({ sessionID: gm.id }).pipe(Effect.timeout("3 seconds"));
    const result = store.get(initial.id)!, diagnosis = result.goal!.diagnoses!.objective!, task = result.assignments[diagnosis.assignment]!;
    assert.ok(gmTurns >= 4, "Native idle must trigger ownership notice, then the actual bounded Wizard path");
    assert.equal(Object.keys(result.assignments).length, 1);
    assert.equal(task.state, "accepted");
    assert.equal(result.concerns[diagnosis.concern]!.disposition, "evidence");
    assert.equal(result.goal!.outcome, "open");
    assert.equal(result.acceptedArtifact, undefined, "An accepted diagnosis is not successful product delivery");
    assert.ok(Object.values(result.evidence).some(e => e.result === "fail"));
    assert.ok(result.actors[task.actor]!.sessionID, "Actual native Wizard session, not just a prepared intent");
    assert.equal(Object.values(result.coordination!.decisions).filter(d => d.versions.at(-1)!.owner === "human").length, 0);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    for (const actor of Object.values(store.get(initial.id)!.actors)) if (actor.sessionID)
      yield* host.session.wait({ sessionID: Session.ID.make(actor.sessionID) }).pipe(Effect.timeout("3 seconds"));
    const jobs = yield* host.experimental.job.list();
    assert.equal(jobs.filter((j: { status: string }) => j.status === "running").length, 0);
    console.log(JSON.stringify({ contract: "native-idle-wizard-ownership", gmTurns, calls, wizard: result.actors[task.actor]!.sessionID, diagnosis: task.state, originalGoal: result.goal!.outcome, humanQuestions: 0, manualJumpStarts: 0, runningJobs: 0 }));
  }))); } finally { store.close(); }
});
