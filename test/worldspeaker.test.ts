import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";
import { answerReceipt, assertArtifactWrite, questionInput, decisionVersion } from "../src/decisions.js";
import { authority } from "../src/native-lifecycle.js";
import { revision } from "../src/schema.js";

// Structural reconstruction, not a replay of private transcripts, remote
// operations, credentials or the original production acceptance contract.
function fixture() {
  const store = new Store(":memory:"), engine = new Engine(store);
  const initial = engine.start("root", "/fixture", {
    source: "original-human",
    text: "Deliver a local plugin prototype. Obtain sandbox license authorization before startup. Preserve independent audits. Do not deploy.",
    interpretation: "GM owns delivery; workers implement; isolate startup authorization",
    constraints: "Local fixture only; no production, network, commit or secret access",
    acceptance: "Independent audits, a working prototype, current evidence and all Three opportunities",
  }, "start");
  const id = initial.id, get = () => store.get(id)!;
  const bind = (actor: string) => {
    const d = Object.values(get().dispatches).find(d => d.actor === actor && d.state === "pending")!;
    assert.ok(d);
    engine.bind(id, d.id, actor); engine.transitionDispatch(id, d.id, "started");
  };
  bind("gm");
  const plan = (milestone: "plan" | "acceptance", artifact: string) => {
    engine.plan(id, "gm", `${artifact}:opportunities`, milestone, artifact, "Review the original scoped outcome, not a substitute status report");
    for (const r of Object.values(get().reviews).filter(r => r.state === "pending" && r.revision === revision(get()))) {
      if (!get().actors[r.perspective]!.sessionID) bind(r.perspective);
      engine.reviewResult(id, r.perspective, `answer:${r.id}`, r.id, "Controlled engine fixture; the stated scope has no additional concern");
    }
  };
  plan("plan", "initial-plan");
  const assign = (key: string, writes: string[] = []) => {
    engine.assign(id, "gm", key, { role: "worker", objective: key, boundaries: "Only the declared fixture scope", acceptance: "Record observed results with limits", dependencies: [], writes });
    return Object.values(get().assignments).at(-1)!;
  };
  const evidence = (session: string, key: string, identity = key, integrated = false) => {
    engine.evidence(id, session, key, {
      artifact: "sandbox/plugin.mjs", identity, method: "Controlled engine regression; no real artifact execution",
      result: "pass", behavior: "The explicitly modeled outcome satisfies this fixture step", limits: "State-machine evidence only",
      ...(integrated ? { claims: [{ requirement: "objective", version: get().goal!.requirements.objective!.version, candidate: identity, purpose: "behavior" as const }] } : {}),
    });
    return Object.values(get().evidence).at(-1)!.id;
  };
  const report = (actor: string, assignment: string, key: string) => {
    const proof = evidence(actor, key);
    engine.result(id, actor, `${key}:report`, assignment, "Observed scoped fixture result; no production claim", [proof]);
    return proof;
  };
  return { store, engine, id, get, bind, plan, assign, evidence, report };
}

test("Worldspeaker sequence keeps GM authority, scoped authorization, unaffected audits and fresh integrated acceptance", () => {
  const f = fixture();
  try {
    const first = f.assign("source audit"), second = f.assign("compatibility audit");
    f.bind(first.actor); f.bind(second.actor);
    const originalProof = f.report(first.actor, first.id, "source-audit");
    const observation = f.get().evidence[originalProof]!;
    assert.equal(authority(f.get(), first.actor).mode, "readonly");
    assert.equal(authority(f.get(), "gm").mode, "active", "A reported child cannot fence GM");
    assert.ok(authority(f.get(), "gm").actions.includes("accept_assignment"));
    assert.equal(f.engine.ensureGoalProgress(f.id)!.goal!.progress!.action, "accept");
    const notified = f.get();
    for (let n = 0; n < 100; n++) f.engine.ensureGoalProgress(f.id);
    assert.equal(f.get().sequence, notified.sequence, "An unchanged coordination stall gets one actionable notice, not repeated work");
    f.engine.acceptAssignment(f.id, "gm", "accept-source", first.id);
    f.report(second.actor, second.id, "compatibility-audit");
    f.engine.acceptAssignment(f.id, "gm", "accept-compatibility", second.id);

    const beforeAuthorization = f.get();
    f.engine.decisionOpen(f.id, "gm", "license-intake", {
      key: "sandbox-license", owner: "human", question: "Authorize this isolated sandbox license startup only?",
      reason: "The fixture human explicitly reserves license acceptance", paths: ["sandbox"],
      options: [{ label: "Authorize isolated startup", description: "Not production approval" }],
    });
    assert.throws(() => f.assign("premature startup", ["sandbox/plugin.mjs"]), /Decision .*not resolved/);
    const origin = { sessionID: "root", messageID: "native-question-message", callID: "native-question-call" };
    f.engine.questionBegin(f.id, "root", "one-question", "decision-sandbox-license", 1, origin);
    f.engine.questionSettle(f.id, "root", "native-answer", "decision-sandbox-license", 1,
      answerReceipt(origin, questionInput(decisionVersion(f.get(), "decision-sandbox-license")), { answers: [["Authorize isolated startup"]] }));
    assert.deepEqual(f.get().objectives, beforeAuthorization.objectives, "Authorization is not a new delivery objective");
    assert.deepEqual(f.get().assignments, beforeAuthorization.assignments);
    assert.deepEqual(f.get().reviews, beforeAuthorization.reviews);
    assert.deepEqual(f.get().evidence, beforeAuthorization.evidence);
    assert.throws(() => f.engine.questionBegin(f.id, "root", "duplicate-question", "decision-sandbox-license", 1, origin), /already/);
    assert.throws(() => assertArtifactWrite(f.get(), "ash", ["sandbox/plugin.mjs"]), /running assignment/);
    assert.throws(() => assertArtifactWrite(f.get(), "gm", ["sandbox/plugin.mjs"]), /running assignment/);

    const obsolete = f.assign("old integration", ["sandbox/plugin.mjs"]);
    const correction = "The isolated prototype must support every authenticated client. Preserve the independent audits and all no-deployment constraints.";
    f.engine.humanInput(f.id, "policy-change", correction);
    assert.equal(authority(f.get(), "gm").mode, "fenced");
    assert.equal(f.engine.ensureGoalProgress(f.id), undefined);
    assert.throws(() => f.engine.goalCandidate(f.id, "gm", "premature-candidate", "prototype-r2", "Not yet classified"), /classification/);
    f.engine.classifyHuman(f.id, "root", "bounded-policy", "policy-change", "correction", [obsolete.id]);
    assert.equal(f.get().assignments[obsolete.id]!.state, "stale");
    for (const t of [first, second]) {
      const retained = f.get().assignments[t.id]!;
      assert.equal(retained.state, "accepted"); assert.equal(retained.revision, 2);
      assert.ok(f.get().evidence[retained.evidence[0]!]!.retainedFrom);
    }
    assert.deepEqual(f.get().evidence[originalProof], observation, "Original evidence is immutable");
    assert.equal(authority(f.get(), "gm").mode, "active");
    assert.ok(f.get().goal!.specification.includes("Do not deploy"));
    f.plan("plan", "corrected-plan");
    const replacement = f.assign("current integration", ["sandbox/plugin.mjs"]);
    f.bind(replacement.actor);
    assertArtifactWrite(f.get(), replacement.actor, ["sandbox/plugin.mjs"]);
    assert.throws(() => assertArtifactWrite(f.get(), replacement.actor, ["user-notes.txt"]), /outside.*scope/);
    f.report(replacement.actor, replacement.id, "component-r2");

    const candidate = "prototype-r2";
    f.engine.goalCandidate(f.id, "gm", "declare-candidate", candidate, "The corrected local prototype");
    const tooEarly = f.evidence("gm", "pre-acceptance-check", candidate, true);
    f.engine.acceptAssignment(f.id, "gm", "accept-current", replacement.id);
    f.plan("acceptance", candidate);
    assert.throws(() => f.engine.accept(f.id, "gm", "reject-stale-integration", candidate, [tooEarly], "Premature proof"), /fresh original current observation/);
    assert.equal(f.get().state, "active");
    const fresh = f.evidence("gm", "post-acceptance-check", candidate, true);
    f.engine.accept(f.id, "gm", "accept-delivery", candidate, [fresh], "The modeled local outcome is verified, with no production claim");
    assert.equal(f.get().state, "closed"); assert.equal(f.get().acceptedArtifact, candidate);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("Worldspeaker recovery never treats Stop or an unknown admission as permission to replay", () => {
  for (const fence of ["unknown", "stopped"] as const) {
    const f = fixture();
    try {
      if (fence === "stopped") f.engine.stop(f.id, "human-stop");
      else f.store.change(f.id, "unknown-native-outcome", w => { Object.values(w!.dispatches)[0]!.state = "uncertain"; return w!; });
      const before = f.get(), events = f.store.events(f.id);
      for (let n = 0; n < 100; n++) assert.equal(f.engine.ensureGoalProgress(f.id), undefined);
      assert.deepEqual(f.get(), before); assert.deepEqual(f.store.events(f.id), events);
      assert.equal(authority(f.get(), "gm").mode, "fenced");
      assert.ok(!authority(f.get(), "gm").actions.includes("assign"));
    } finally { f.store.close(); }
  }
});
