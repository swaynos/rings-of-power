import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "./procedural-engine.js";
import { Store } from "../src/store.js";
import { instructions } from "../src/roles.js";
import { actorMode, readOnlyPermission, readOnlyTool } from "../src/native-lifecycle.js";
import type { Assignment } from "../src/schema.js";

const original = {
  source: "human-original",
  text: "Read alpha.json and beta.json. Verify each expectedSum and their combined sum. Do not edit, use shell, commit, or access external services.",
  interpretation: "Inspect both files and independently verify their sums and combined sum.",
  constraints: "Read-only: do not edit files, use shell, commit, or access external services. Use file reads and in-runtime arithmetic with Rings coordination.",
  acceptance: "Both files are inspected; each computed sum is compared with expectedSum; the combined sum is verified.",
};
const correction = "Change the requirement: verify alpha.json only. Do not verify beta.json or a combined sum. Report the independently checked alpha sum. Preserve the read-only constraints.";
function setup() {
  const store = new Store(":memory:"); const engine = new Engine(store, () => 100, 10);
  const initial = engine.start("root", "/fixture", original, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const bind = (actor: string) => { const d = Object.values(get().dispatches).find(d => d.actor === actor && d.state === "pending")!; engine.bind(id, d.id, actor); engine.transitionDispatch(id, d.id, "started"); };
  bind("gm"); engine.plan(id, "gm", "plan-1", "plan", "both-files-v1", original.interpretation);
  for (const p of ["nenya", "vilya", "narya"]) {
    bind(p); const r = Object.values(get().reviews).find(r => r.perspective === p)!;
    engine.reviewResult(id, p, `review-1:${p}`, r.id, "Inspected the original plan; no material concern");
  }
  const assign = (key: string) => {
    engine.assign(id, "gm", key, { role: "worker", objective: key, boundaries: "Artifact read-only; use file reads and arithmetic, no shell or external services", acceptance: "Report exact observed content and independently checked result through typed Rings evidence/result", dependencies: [], writes: [] });
    const t = Object.values(get().assignments).at(-1)!; bind(t.actor); return t;
  };
  const evidence = (actor: string, key: string, identity = key) => {
    engine.evidence(id, actor, key, { artifact: "alpha.json", identity, method: "Direct file read and in-runtime arithmetic", result: "pass", behavior: "Observed values [4,7,9]; independent sum 20 matches expectedSum 20", limits: "Only the observed alpha content, no beta or combined verification" });
    return Object.keys(get().evidence).at(-1)!;
  };
  const report = (t: Assignment, key: string) => { const proof = evidence(t.actor, key); engine.result(id, t.actor, `report:${key}`, t.id, "Independently checked the assigned artifact", [proof]); return proof; };
  return { store, engine, id, get, bind, assign, evidence, report };
}

test("alpha-only correction replaces contradictory acceptance while preserving exact human sources, full constraints and evidence", () => {
  const f = setup(); try {
    const old = f.assign("Verify both files"); const proof = f.evidence(old.actor, "old-observation");
    const previous = f.get().objectives[0]!; const observation = f.get().evidence[proof]!;
    f.engine.correct(f.id, "correct", "human-alpha-only", correction);
    const current = f.get().objectives.at(-1)!;
    assert.equal(current.revision, 2); assert.equal(current.source, "human-alpha-only"); assert.equal(current.text, correction);
    assert.equal(current.constraints, original.constraints, "do not lose any original human constraint");
    assert.notEqual(current.acceptance, original.acceptance); assert.ok(current.acceptance.endsWith(correction));
    assert.doesNotMatch(current.acceptance, /Both files are inspected|the combined sum is verified/);
    assert.match(current.acceptance, /Retain prior requirements and constraints only where consistent/);
    assert.match(current.interpretation, /exact human correction.*do not expand the requested scope/);
    assert.deepEqual(f.get().objectives[0], previous); assert.deepEqual(f.get().evidence[proof], observation);
    assert.equal(f.get().assignments[old.id]!.state, "stale"); assert.equal(f.get().cancellations[old.actor], "pending");
    assert.ok(Object.values(f.get().reviews).every(r => r.state === "stale"));
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("classification of original human input uses the same source-driven correction criteria atomically", () => {
  const f = setup(); try {
    const previous = f.get().objectives[0]!;
    f.engine.humanInput(f.id, "human-message-alpha-only", correction);
    const count = f.store.events(f.id).length;
    f.engine.classifyHuman(f.id, "root", "classify-correction", "human-message-alpha-only", "correction", ["*"]);
    assert.equal(f.store.events(f.id).length, count + 1);
    const current = f.get().objectives.at(-1)!;
    assert.equal(current.source, "human-message-alpha-only"); assert.equal(current.text, correction); assert.equal(current.constraints, original.constraints);
    assert.ok(current.acceptance.endsWith(correction)); assert.doesNotMatch(current.acceptance, /Both files are inspected|the combined sum is verified/);
    assert.deepEqual(f.get().humanInputs["human-message-alpha-only"], { text: correction, state: "correction" });
    assert.deepEqual(f.get().objectives[0], previous);
  } finally { f.store.close(); }
});

test("bounded correction preserves unaffected accepted outcomes and original observation provenance", () => {
  const f = setup(); try {
    const affected = f.assign("Affected verification");
    const retained = f.assign("Unaffected source-metadata check"); const proof = f.report(retained, "unaffected-observation");
    f.engine.acceptAssignment(f.id, "gm", "accept-unaffected", retained.id);
    const observation = f.get().evidence[proof]!; const previous = f.get().objectives[0]!;
    f.engine.correct(f.id, "bounded-correction", "human-narrow-scope", correction, [affected.id]);
    assert.equal(f.get().assignments[affected.id]!.state, "stale");
    const currentRetained = f.get().assignments[retained.id]!;
    assert.equal(currentRetained.state, "accepted"); assert.equal(currentRetained.revision, 2);
    const applicable = f.get().evidence[currentRetained.evidence[0]!]!;
    assert.equal(applicable.retainedFrom, proof); assert.equal(applicable.sequence, observation.sequence);
    assert.equal(applicable.applicability!.assignment, retained.id); assert.equal(applicable.applicability!.source, "human-narrow-scope");
    assert.deepEqual(f.get().evidence[proof], observation); assert.deepEqual(f.get().objectives[0], previous);
    assert.ok(f.get().objectives.at(-1)!.acceptance.endsWith(correction));
  } finally { f.store.close(); }
});

test("successive corrections preserve history without accumulating obsolete acceptance or inventing new requirements", () => {
  const f = setup(); try {
    f.engine.correct(f.id, "correction-2", "human-2", correction);
    const second = f.get().objectives[1]!;
    const thirdSource = "Report the alpha check in one sentence. Keep all other compatible requirements and read-only constraints.";
    f.engine.correct(f.id, "correction-3", "human-3", thirdSource);
    const third = f.get().objectives.at(-1)!;
    assert.deepEqual(f.get().objectives[0], { ...original, revision: 1 }); assert.deepEqual(f.get().objectives[1], second);
    assert.equal(third.text, thirdSource); assert.equal(third.constraints, original.constraints);
    assert.ok(third.acceptance.endsWith(thirdSource)); assert.match(third.acceptance, /Retain prior requirements and constraints only where consistent/);
    assert.ok(!third.acceptance.includes(second.acceptance)); assert.ok(!third.acceptance.includes(original.acceptance));
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("a stopped correction updates criteria without resuming native work", () => {
  const f = setup(); try {
    f.engine.stop(f.id, "human-stop"); const before = f.get();
    f.engine.correct(f.id, "stopped-correction", "human-2", correction);
    assert.equal(f.get().state, "stopped"); assert.equal(f.get().generation, before.generation);
    assert.deepEqual(f.get().dispatches, before.dispatches); assert.deepEqual(f.get().cancellations, before.cancellations);
    assert.ok(f.get().objectives.at(-1)!.acceptance.endsWith(correction));
    assert.throws(() => f.engine.plan(f.id, "gm", "forbidden-plan", "plan", "v2", correction), /Workflow is stopped/);
  } finally { f.store.close(); }
});

test("artifact-read-only correction admits typed reviews and worker reporting, then closes with fresh integrated evidence", () => {
  const f = setup(); try {
    const identities = f.get().actors;
    f.engine.correct(f.id, "correction", "human-alpha-only", correction);
    assert.throws(() => f.engine.plan(f.id, "gm", "wrong-first-milestone", "change", "alpha-change-v2", correction), /Create all Three current plan review opportunities first/);
    f.engine.plan(f.id, "gm", "plan-2", "plan", "alpha-only-v2", correction);
    for (const r of Object.values(f.get().reviews).filter(r => r.revision === 2)) {
      assert.equal(actorMode(f.get(), r.perspective), "active", "artifact read-only is not a native actor fence");
      f.engine.reviewResult(f.id, r.perspective, `review-2:${r.id}`, r.id, "Fresh alpha-only read; no material concern");
    }
    const worker = f.assign("Read alpha.json only and independently check 4+7+9=20");
    assert.equal(actorMode(f.get(), worker.actor), "active"); assert.deepEqual(worker.writes, []);
    f.report(worker, "alpha-only-proof");
    assert.equal(actorMode(f.get(), worker.actor), "readonly", "reported native authority remains fenced as before");
    assert.equal(readOnlyTool("execute"), false); assert.equal(readOnlyTool("rings_control"), true); assert.equal(readOnlyPermission("edit"), false);
    f.engine.acceptAssignment(f.id, "gm", "accept-worker", worker.id);
    const artifact = "alpha-content-v2"; const integrated = f.evidence("gm", "fresh-integrated-alpha", artifact);
    f.engine.plan(f.id, "gm", "acceptance-2", "acceptance", artifact, "Fresh alpha-only artifact: values [4,7,9], expectedSum 20; no beta/combined verification");
    for (const r of Object.values(f.get().reviews).filter(r => r.milestone === "acceptance")) f.engine.reviewResult(f.id, r.perspective, `acceptance:${r.id}`, r.id, "Inspected current alpha evidence; no material concern");
    f.engine.accept(f.id, "gm", "close", artifact, [integrated], "Alpha independently sums to 20 and matches expectedSum; corrected scope respected");
    assert.equal(f.get().state, "closed"); assert.equal(f.get().acceptedArtifact, artifact);
    assert.equal(Object.values(f.get().reviews).filter(r => r.revision === 2 && r.state === "answered").length, 6);
    for (const actor of ["gm", "nenya", "vilya", "narya"]) assert.deepEqual(f.get().actors[actor], identities[actor], "persistent participant identity remains unchanged");
  } finally { f.store.close(); }
});

test("every role distinguishes artifact read-only from explicit native turn fences without weakening denial handling", () => {
  for (const [role, instruction] of Object.entries(instructions)) {
    assert.match(instruction, /artifact read-only from a runtime turn fence/, role);
    assert.match(instruction, /prohibits artifact writes, not typed Rings coordination/, role);
    assert.match(instruction, /using execute when that is their offered route/, role);
    assert.match(instruction, /Only an explicit native runtime turn restriction or actual tool denial establishes a runtime fence/, role);
    assert.match(instruction, /do not infer one from artifact constraints or participant prose/, role);
    assert.match(instruction, /native runtime explicitly marks this turn read-only or stopped.*rings_control.*never invoke execute/, role);
    assert.match(instruction, /Preserve native permissions/, role);
  }
  assert.match(instructions["rings-game-master"]!, /After a human correction, create a new revision-current plan before change or acceptance/);
  assert.match(instructions["rings-game-master"]!, /exact corrected source supersedes conflicting prior criteria/);
});
