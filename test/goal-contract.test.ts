import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { goalSummary, requirementState, requirementReady } from "../src/goals.js";
import { coordinationDigest } from "../src/view.js";
import { createHash } from "node:crypto";
import { invariant } from "../src/schema.js";
function fixture(kind: "delivery" | "assessment" = "delivery") {
  const store = new Store(":memory:"); let clock = 100;
  const e = new Engine(store, () => clock, 10);
  const w = e.start("root", "/fixture", { kind, source: "human", text: kind === "delivery" ? "Deliver working invoice" : "Assess invoice accuracy and report the findings", interpretation: "Follow original request", constraints: "No commit; preserve tests", acceptance: kind === "delivery" ? "Invoice regression passes" : "Supported assessment and accurate limitations" }, "start");
  const id = w.id, get = () => store.get(id)!;
  e.bind(id, Object.keys(w.dispatches)[0]!, "gm"); e.transitionDispatch(id, Object.keys(w.dispatches)[0]!, "started");
  e.plan(id, "gm", "plan", "plan", "plan-v1", "Investigate, repair within original authority, verify; do not replace goal with reporting");
  for (const d of Object.values(get().dispatches).filter(d => d.actor !== "gm")) { e.bind(id, d.id, d.actor); e.transitionDispatch(id, d.id, "started"); e.markNotified(id, "notify:" + d.id, d.reference!); }
  const observation = (key: string, result: "pass" | "fail" | "unverified", purpose: "behavior" | "assessment" | "report", identity = "product-v1", resolves: string[] = [], requirement = "objective") => {
    e.evidence(id, "gm", key, { artifact: purpose === "report" ? "blocked report" : "invoice", identity, method: "Independent fixture observation", result, behavior: purpose === "report" ? "Report accurately says product is blocked" : "Observed required result", limits: "Deterministic engine fixture, not actual invoice execution", claims: [{ requirement, version: get().goal!.requirements[requirement]!.version, candidate: identity, purpose, resolves }] });
    return Object.values(get().evidence).at(-1)!.id;
  };
  const reviews = (artifact: string) => { e.plan(id, "gm", "acceptance:" + artifact, "acceptance", artifact, "Does the ORIGINAL goal hold? Not merely report accuracy."); clock += 20; e.expire(id); };
  return { e, id, store, get, observation, reviews };
}
test("baseline report-for-goal substitution is rejected even with passing report and complete formal reviews", () => {
  const f = fixture(); try {
    const failed = f.observation("failure", "fail", "behavior");
    const report = f.observation("report", "pass", "report", "blocked-report-v1"); f.reviews("blocked-report-v1");
    assert.throws(() => f.e.accept(f.id, "gm", "close", "blocked-report-v1", [report], "Truthful blocked report, not product release"), /Original goal remains unmet/);
    assert.equal(f.get().state, "active"); assert.equal(f.get().evidence[failed]!.result, "fail"); assert.equal(requirementState(f.get(), "objective").state, "failed");
    assert.equal(f.get().objectives.length, 1); assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});
test("renaming the artifact or selecting around a current failure cannot close the goal", () => {
  const f = fixture(); try {
    f.e.goalCandidate(f.id, "gm", "candidate", "product-v1", "Initial frozen candidate");
    f.observation("fail", "fail", "behavior");
    const p = f.observation("incomplete", "pass", "behavior"); f.reviews("product-v1");
    assert.throws(() => f.e.accept(f.id, "gm", "omit", "product-v1", [p], "Ignore failure"), /unresolved/);
    assert.throws(() => f.e.accept(f.id, "gm", "rename", "report-v2", [p], "Different name"), /integrated evidence|current goal candidate/);
  } finally { f.store.close(); }
});
test("repair resolves negative behavior explicitly and legitimately completes the original goal", () => {
  const f = fixture(); try {
    f.e.goalCandidate(f.id, "gm", "c1", "product-v1", "Before repair"); const fail = f.observation("baseline", "fail", "behavior");
    f.e.goalRecovery(f.id, "gm", "recover", { action: "begin", requirement: "objective", classification: "defect", hypothesis: "Wrong discount order", change: "Apply discount before tax", expected: "Regression computes 108" });
    const episode = Object.keys(f.get().goal!.recoveries)[0]!;
    f.e.goalCandidate(f.id, "gm", "c2", "product-v2", "Changed formula, preserved previous package");
    const pass = f.observation("repaired", "pass", "behavior", "product-v2", [fail]);
    f.e.goalRecovery(f.id, "gm", "finish", { action: "finish", episode, evidence: [pass], progress: true, rationale: "Same regression now passes on successor; baseline retained" });
    f.reviews("product-v2"); f.e.accept(f.id, "gm", "close", "product-v2", [pass], "Original required behavior verified");
    assert.equal(f.get().state, "closed"); assert.equal(f.get().goal!.outcome, "succeeded"); assert.equal(f.get().evidence[fail]!.result, "fail");
  } finally { f.store.close(); }
});
test("a requested negative assessment can complete; a report claim cannot be relabelled by selection", () => {
  const f = fixture("assessment"); try {
    const p = f.observation("assessment", "pass", "assessment", "assessment-v1"); f.reviews("assessment-v1");
    f.e.accept(f.id, "gm", "close", "assessment-v1", [p], "Evidence establishes invoice is wrong; assessment complete");
    assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});
test("stale requirement versions, fabricated resolutions and wrong candidates are rejected transactionally", () => {
  const f = fixture(); try {
    f.e.goalCandidate(f.id, "gm", "candidate", "product-v1", "Frozen"); const before = f.get();
    for (const claim of [{ requirement: "objective", version: 99, candidate: "product-v1", purpose: "behavior" }, { requirement: "objective", version: 1, candidate: "other", purpose: "behavior" }, { requirement: "objective", version: 1, candidate: "product-v1", purpose: "behavior", resolves: ["invented"] }]) {
      assert.throws(() => f.e.evidence(f.id, "gm", "bad:" + JSON.stringify(claim), { artifact: "invoice", identity: "product-v1", method: "Check", result: "pass", behavior: "Test", limits: "", claims: [claim as any] }));
      assert.deepEqual(f.get(), before);
    }
  } finally { f.store.close(); }
});
test("human wait holds only its dependent assignments, not independent work", () => {
  const f = fixture(); try {
    f.e.goalRequirement(f.id, "gm", "external", { key: "external", text: "Read actual device observations", criterion: "Actual device report received", purpose: "assessment", required: true, dependencies: [] });
    f.e.goalWait(f.id, "gm", "wait", { action: "wait", requirement: "external", kind: "external", owner: "device operator", condition: "Actual report supplied", reason: "No observation yet" });
    assert.equal(requirementReady(f.get(), ["objective"]), true); assert.equal(requirementReady(f.get(), ["external"]), false);
    assert.throws(() => f.e.assign(f.id, "gm", "blocked", { role: "worker", objective: "Dependent", boundaries: "Read", acceptance: "Actual report", dependencies: [], writes: [], requirements: ["external"] }), /waiting/);
    f.e.assign(f.id, "gm", "independent", { role: "worker", objective: "Independent diagnosis", boundaries: "Read only", acceptance: "Source findings", dependencies: [], writes: [], requirements: ["objective"] });
    assert.equal(Object.keys(f.get().assignments).length, 1);
    assert.throws(() => f.e.goalWait(f.id, "gm", "fake-wake", { action: "wake", requirement: "external", reason: "Time passed", evidence: [] }), /new evidence/);
  } finally { f.store.close(); }
});
test("recovery is finite, persists across reload/replanning, and repeated nonprogress requires investigation", () => {
  const f = fixture(); try {
    f.e.goalCandidate(f.id, "gm", "observed-baseline", "product-v1", "Actual candidate exercised by the bounded observation");
    for (let n = 0; n < 2; n++) {
      f.e.goalRecovery(f.id, "gm", "begin:" + n, { action: "begin", requirement: "objective", classification: "measurement", hypothesis: "Evaluator may omit movement question", change: "Inspect recorded questions", expected: "Distinguish absent elicitation from misunderstood flow" });
      const id = Object.keys(f.get().goal!.recoveries).at(-1)!; const proof = f.observation("no-progress:" + n, "unverified", "report");
      f.e.goalRecovery(f.id, "gm", "finish:" + n, { action: "finish", episode: id, evidence: [proof], progress: false, rationale: "No new distinguishing evidence" });
    }
    const e2 = new Engine(f.store);
    assert.throws(() => e2.goalRecovery(f.id, "gm", "retry", { action: "begin", requirement: "objective", classification: "setup", hypothesis: "Try again", change: "Same", expected: "Pass" }), /Wizard/);
    assert.equal(Object.keys(f.get().goal!.recoveries).length, 2);
    assert.equal((goalSummary(f.get()) as any).episodes, 2);
    assert.match(coordinationDigest(f.get(), "gm"), /Invoice regression passes/);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});
test("goal-wide budget cannot reset by adding requirement aliases or changing candidate", () => {
  const f = fixture(); try {
    f.e.stop(f.id, "stop"); f.e.goalPolicy(f.id, "root", "policy", { perRequirement: 1, total: 1, nonprogress: 2 }, "Bounded fixture");
    f.store.change(f.id, "native-confirm", w => { w!.cancellations = {}; return w!; }); f.e.resume(f.id, "human");
    f.e.goalCandidate(f.id, "gm", "observed-baseline", "product-v1", "Actual candidate exercised by the bounded setup observation");
    f.e.goalRecovery(f.id, "gm", "begin", { action: "begin", requirement: "objective", classification: "setup", hypothesis: "Path bug", change: "Absolute path", expected: "Setup succeeds" });
    const ep = Object.keys(f.get().goal!.recoveries)[0]!; const proof = f.observation("failure", "fail", "report");
    f.e.goalRecovery(f.id, "gm", "finish", { action: "finish", episode: ep, evidence: [proof], progress: false, rationale: "Setup still fails" });
    f.e.goalRequirement(f.id, "gm", "alias", { key: "other", text: "Other", criterion: "Other observed condition", purpose: "behavior", required: true, dependencies: [] });
    assert.throws(() => f.e.goalRecovery(f.id, "gm", "begin2", { action: "begin", requirement: "other", classification: "defect", hypothesis: "New name", change: "Same", expected: "Pass" }), /budget exhausted/);
    assert.equal(f.get().state, "active"); assert.equal(f.get().goal!.outcome, "exhausted");
  } finally { f.store.close(); }
});
test("unknown effects and Stop never grant automatic recovery permission", () => {
  const f = fixture(); try {
    f.e.goalWait(f.id, "gm", "unknown", { action: "wait", requirement: "objective", kind: "unknown", owner: "original operator", condition: "Native effect positively reconciled", reason: "Request interrupted" });
    const proof = f.observation("report", "pass", "report");
    assert.throws(() => f.e.goalWait(f.id, "gm", "wake", { action: "wake", requirement: "objective", reason: "Assumed idle", evidence: [proof] }), /native reconciliation/);
    f.e.stop(f.id, "stop"); assert.throws(() => f.e.goalRecovery(f.id, "gm", "forbidden", { action: "begin" }), /stopped/);
    assert.equal(f.get().state, "stopped");
  } finally { f.store.close(); }
});
test("additive premature-closure recovery preserves event prefix, actors, decisions and original source; never resumes", () => {
  const f = fixture("assessment"); try {
    const p = f.observation("assessment", "pass", "assessment", "assessment-v1"); f.reviews("assessment-v1"); f.e.accept(f.id, "gm", "close", "assessment-v1", [p], "Assessment");
    const before = f.get(), history = f.store.events(f.id);
    f.e.recoverClosed(f.id, "root", "human-recovery", "Original human requests continuation, not old acceptance relabelling");
    const after = f.get(); assert.equal(after.state, "stopped"); assert.equal(after.root, before.root); assert.deepEqual(after.actors, before.actors); assert.deepEqual(after.coordination, before.coordination);
    assert.equal(after.objectives[0]!.text, before.objectives[0]!.text); assert.equal(after.goal!.closures[0]!.artifact, "assessment-v1"); assert.equal(after.acceptedArtifact, undefined);
    assert.deepEqual(f.store.events(f.id).slice(0, history.length), history); assert.deepEqual(f.store.replay(f.id), after);
    f.e.recoverClosed(f.id, "root", "human-recovery", "Duplicate intent"); assert.deepEqual(f.get(), after);
  } finally { f.store.close(); }
});
test("writer epoch fences old binaries and already-open old connections, retaining historical schema replay", () => {
  const path = join(mkdtempSync(join(tmpdir(), "rings-goal-epoch-")), "state.sqlite"); const s = new Store(path);
  try {
    const old = new DatabaseSync(path);
    try { assert.equal(s.writerEpoch(), 2); assert.throws(() => old.prepare("UPDATE contract SET version=1").run(), /rings_writer_epoch/); }
    finally { old.close(); }
    const engine = readFileSync(new URL("../src/store.js", import.meta.url), "utf8"); assert.match(engine, /upgradeWriterEpoch/);
  } finally { s.close(); }
});
test("requirement immutability and mandatory original objective survive invalid mutations", () => {
  const f = fixture(); try {
    assert.throws(() => f.e.goalRequirement(f.id, "gm", "replace", { key: "objective", text: "Just report", criterion: "Report accurate", purpose: "assessment", required: false, dependencies: [] }), /cannot remove|already exists/i);
    assert.throws(() => f.store.change(f.id, "delete-root", w => { delete w!.goal!.requirements.objective; return w!; }), /original objective/);
    assert.throws(() => f.e.goalPolicy(f.id, "gm", "policy", { perRequirement: 100, total: 100, nonprogress: 100 }, "More retries"), /cannot perform/);
    invariant(f.get());
  } finally { f.store.close(); }
});

test("approval requires the exact-candidate native human receipt, not GM or an unrelated answer", () => {
  const f = fixture(); try {
    const d = { key: "approval", question: "Approve complete exact package product-v1?", owner: "human" as const, reason: "Explicit fixture human-reserved gate", paths: [], options: [{ label: "Approve product-v1", description: "Approve this exact package" }, { label: "Reject", description: "Do not approve" }] };
    f.e.decisionOpen(f.id, "gm", "open", d);
    f.e.goalRequirement(f.id, "gm", "approval", { key: "approval", text: "Human approval", criterion: "Original native approval names full package", purpose: "approval", required: true, dependencies: [], approval: { decision: "decision-approval", version: 1 } });
    f.e.goalCandidate(f.id, "gm", "candidate", "product-v1", "Frozen candidate");
    const proof = f.observation("behavior", "pass", "behavior");
    assert.throws(() => f.e.accept(f.id, "gm", "premature", "product-v1", [proof], "Council says ready"), /not resolved|approval.*unverified/);
    assert.throws(() => f.e.decisionResolve(f.id, "gm", "fake", "decision-approval", 1, "Approve product-v1", "GM approval"), /native receipt/);
    const input = { questions: [{ header: "Fixture", question: d.question, options: d.options }] };
    const origin = { sessionID: "root", messageID: "fixture-native-answer", callID: "fixture-call" }, answers = [["Approve product-v1"]];
    const receipt = { ...origin, input, answers, sha256: createHash("sha256").update(JSON.stringify([origin, input, answers])).digest("hex") };
    f.e.questionSettle(f.id, "root", "native-receipt", "decision-approval", 1, receipt);
    assert.equal(requirementState(f.get(), "approval").state, "satisfied");
    f.e.goalCandidate(f.id, "gm", "successor", "product-v2", "New package needs new approval");
    assert.equal(requirementState(f.get(), "approval").state, "unverified");
  } finally { f.store.close(); }
});
test("human correction retains named requirements, exact previous source and cumulative recovery history", () => {
  const f = fixture(); try {
    f.e.goalRequirement(f.id, "gm", "extra", { key: "notes", text: "Preserve user notes", criterion: "Notes remain unchanged", purpose: "behavior", required: true, dependencies: [] });
    const sourceHash = f.get().goal!.sourceHash;
    f.e.correct(f.id, "correction", "human-2", "Also verify the zero-tax case", "all");
    const w = f.get(); assert.equal(w.goal!.requirements.notes!.required, true); assert.equal(w.goal!.requirements.notes!.version, 2);
    assert.ok(w.objectives.at(-1)!.references?.some(r => r.sha256 === sourceHash));
    assert.deepEqual(f.store.replay(f.id), w);
  } finally { f.store.close(); }
});

test("new assignments, rework and direct positive evidence cannot bypass recovery accounting", () => {
  const f = fixture(); try {
    const failure = f.observation("failed", "fail", "behavior");
    assert.throws(() => f.e.assign(f.id, "gm", "unbudgeted", { role: "worker", objective: "Rename repair", boundaries: "Invoice", acceptance: "Pass", dependencies: [], writes: ["invoice.mjs"], requirements: [] }), /bounded goal_recovery/);
    assert.throws(() => f.observation("unbudgeted-pass", "pass", "behavior", "product-v2", [failure]), /bounded goal_recovery/);
    assert.equal(f.get().state, "active"); assert.equal(Object.keys(f.get().goal!.recoveries).length, 0);
  } finally { f.store.close(); }
});

test("explicit independent write requirements can progress while the root delivery waits", () => {
  const f = fixture(); try {
    f.e.goalRequirement(f.id, "gm", "notes", { key: "notes", text: "Prepare independent notes", criterion: "Notes reflect available sources", purpose: "behavior", required: true, dependencies: [] });
    f.e.goalWait(f.id, "gm", "wait-root", { action: "wait", requirement: "objective", kind: "external", owner: "device operator", condition: "Actual device report supplied", reason: "External observation absent" });
    f.e.assign(f.id, "gm", "independent-notes", { role: "worker", objective: "Prepare independent notes", boundaries: "Only notes.txt", acceptance: "Notes accurate", dependencies: [], writes: ["notes.txt"], requirements: ["notes"] });
    const task = Object.values(f.get().assignments)[0]!;
    assert.deepEqual(task.requirements, ["notes"]); assert.equal(requirementReady(f.get(), task.requirements), true);
    assert.equal(requirementState(f.get(), "objective").state, "waiting");
    assert.equal(f.get().state, "active"); assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("late failed-candidate registration preserves observations without trapping admitted recovery", () => {
  const f = fixture(); try {
    const failed = f.observation("baseline", "fail", "behavior");
    f.e.goalRecovery(f.id, "gm", "repair", { action: "begin", requirement: "objective", classification: "defect", hypothesis: "Wrong formula", change: "Fix discount order", expected: "Same regression passes" });
    assert.throws(() => f.e.goalCandidate(f.id, "gm", "skip-baseline", "product-v2", "Unregistered successor"), /already-observed failed candidate.*product-v1/);
    f.e.goalCandidate(f.id, "gm", "record-baseline", "product-v1", "Exact identity from retained negative observation");
    f.e.goalCandidate(f.id, "gm", "successor", "product-v2", "Authorized repair successor");
    assert.equal(f.get().goal!.candidates[1]!.predecessor, "product-v1");
    assert.equal(f.get().evidence[failed]!.result, "fail");
    assert.equal(requirementState(f.get(), "objective").state, "recovering");
  } finally { f.store.close(); }
});

test("repeated known negative observations preserve failures without notification/review loops", () => {
  const f = fixture(); try {
    f.observation("first-negative", "fail", "behavior");
    f.reviews("product-v1");
    const reviews = structuredClone(f.get().reviews);
    f.observation("same-failure-again", "fail", "behavior");
    assert.deepEqual(f.get().reviews, reviews);
    assert.equal(Object.values(f.get().messages).filter(m => m.kind === "required-outcome-unmet").length, 1);
    assert.equal(Object.values(f.get().evidence).filter(e => e.result === "fail").length, 2);
    const report = f.observation("accurate-report", "pass", "report");
    assert.throws(() => f.e.accept(f.id, "gm", "false-delivery", "product-v1", [report], "Known failure remains"), /Original goal remains unmet/);
  } finally { f.store.close(); }
});
test("a failed subject observation does not mean a requested assessment failed", () => {
  const f = fixture("assessment"); try {
    const failure = f.observation("subject-failed", "fail", "behavior");
    assert.equal(Object.values(f.get().messages).filter(m => m.kind === "required-outcome-unmet").length, 0);
    const assessment = f.observation("supported-assessment", "pass", "assessment");
    f.reviews("product-v1"); f.e.accept(f.id, "gm", "complete-assessment", "product-v1", [assessment], "Supported negative assessment; subject still fails");
    assert.equal(f.get().state, "closed"); assert.equal(f.get().evidence[failure]!.result, "fail");
    assert.equal(Object.keys(f.get().goal!.recoveries).length, 0);
  } finally { f.store.close(); }
});
test("bounded measurement recovery corrects an assessment claim without changing its raw finding", () => {
  const f = fixture("assessment"); try {
    f.e.goalCandidate(f.id, "gm", "observed-baseline", "product-v1", "Actual candidate exercised by the bounded observation");
    const wrongClaim = f.observation("misbound-product-failure", "fail", "assessment");
    f.e.goalRecovery(f.id, "gm", "measurement", { action: "begin", requirement: "objective", classification: "measurement", hypothesis: "Subject failure was incorrectly attributed to assessment completion", change: "Freshly substantiate the accurate negative assessment; retain subject failure", expected: "Supported assessment succeeds without claiming repaired behavior" });
    const episode = Object.keys(f.get().goal!.recoveries)[0]!;
    const corrected = f.observation("corrected-assessment", "pass", "assessment", "product-v1", [wrongClaim]);
    f.e.goalRecovery(f.id, "gm", "finish-measurement", { action: "finish", episode, evidence: [corrected], progress: true, rationale: "Corrected claim attribution; no product repair or observation alteration" });
    f.reviews("product-v1"); f.e.accept(f.id, "gm", "accept-assessment", "product-v1", [corrected], "Accurate negative assessment only");
    assert.equal(f.get().evidence[wrongClaim]!.result, "fail"); assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});
test("candidate and independent recovery changes preserve unrelated waiting outcome", () => {
  const f = fixture(); try {
    f.e.goalRequirement(f.id, "gm", "device", { key: "device", text: "Actual device report", criterion: "Genuine externally supplied report", purpose: "behavior", required: true, dependencies: [] });
    f.e.goalWait(f.id, "gm", "wait-device", { action: "wait", requirement: "device", kind: "external", owner: "operator", condition: "Genuine report received", reason: "Not yet available" });
    f.e.goalCandidate(f.id, "gm", "candidate", "product-v1", "Frozen");
    assert.equal(f.get().goal!.outcome, "waiting");
    f.e.goalRecovery(f.id, "gm", "independent-recovery", { action: "begin", requirement: "objective", classification: "setup", hypothesis: "Local verification path", change: "Use known path", expected: "Independent behavior verified" });
    assert.equal(f.get().goal!.outcome, "waiting");
    const episode = Object.keys(f.get().goal!.recoveries)[0]!, proof = f.observation("independent-pass", "pass", "behavior");
    f.e.goalRecovery(f.id, "gm", "finish-independent", { action: "finish", episode, evidence: [proof], progress: true, rationale: "Independent verification completed; external gate unchanged" });
    assert.equal(f.get().goal!.outcome, "waiting"); assert.equal(requirementState(f.get(), "device").state, "waiting");
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("assessment decomposition cannot add direct or transitive product-conformance gates", () => {
  const f = fixture("assessment"); try {
    const before = f.get();
    assert.throws(() => f.e.goalRequirement(f.id, "gm", "wrong-required-behavior", { key: "product", text: "Determine test result", criterion: "Unchanged test must pass", purpose: "behavior", required: true, dependencies: [] }), /assessment-only goal cannot acquire/);
    assert.deepEqual(f.get(), before);
    f.e.goalRequirement(f.id, "gm", "optional-subject", { key: "subject", text: "Subject conformance finding", criterion: "Subject's actual behavior", purpose: "behavior", required: false, dependencies: [] });
    assert.throws(() => f.e.goalRequirement(f.id, "gm", "wrong-dependency", { key: "analysis", text: "Accurate analysis", criterion: "Supported conclusion", purpose: "assessment", required: true, dependencies: ["subject"] }), /through dependencies/);
    f.e.goalRequirement(f.id, "gm", "optional-middle", { key: "middle", text: "Optional view", criterion: "Optional intermediate observation", purpose: "assessment", required: false, dependencies: ["subject"] });
    assert.throws(() => f.e.goalRequirement(f.id, "gm", "wrong-transitive", { key: "analysis", text: "Accurate analysis", criterion: "Supported conclusion", purpose: "assessment", required: true, dependencies: ["middle"] }), /through dependencies/);
    f.e.goalRequirement(f.id, "gm", "good-assessment", { key: "analysis", text: "Determine test result", criterion: "Run unchanged test and accurately report its actual result", purpose: "assessment", required: true, dependencies: [] });
    assert.equal(f.get().goal!.requirements.analysis!.purpose, "assessment");
    assert.equal(f.get().goal!.requirements.subject!.required, false);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});


test("same-purpose supplemental observations resolve across candidates without satisfying the required assessment", () => {
  const f = fixture(); try {
    f.e.goalRequirement(f.id, "gm", "gate-report", { key: "gate-report", text: "Accurately assess a prescribed gate", criterion: "Record and accurately explain the actual gate outcome, including failure", purpose: "assessment", required: true, dependencies: [] });
    f.e.goalCandidate(f.id, "gm", "baseline", "product-v1", "Actual observed baseline");
    const failed = f.observation("subject-gate-failed", "fail", "behavior", "product-v1", [], "gate-report");
    f.e.goalRecovery(f.id, "gm", "gate-recovery", { action: "begin", requirement: "gate-report", classification: "measurement", hypothesis: "Keep subject behavior distinct from assessment accuracy", change: "Observe the actual corrected successor and preserve its prior negative", expected: "Same-purpose exact negative linkage with a separate accurate assessment" });
    const episode = Object.keys(f.get().goal!.recoveries)[0]!;
    f.e.goalCandidate(f.id, "gm", "successor", "product-v2", "A separately authorized corrected artifact, not a relabeled baseline");
    const before = f.get();
    assert.throws(() => f.observation("assessment-cannot-resolve-behavior", "pass", "assessment", "product-v2", [failed], "gate-report"), /same requirement\/version\/purpose|same requirement\/criterion/);
    assert.deepEqual(f.get(), before);
    const repaired = f.observation("same-purpose-subject-correction", "pass", "behavior", "product-v2", [failed], "gate-report");
    assert.equal(requirementState(f.get(), "gate-report").state, "recovering", "A behavior pass does not substitute for the requested supported assessment or finish its active episode");
    assert.equal(f.get().evidence[failed]!.result, "fail");
    const assessment = f.observation("separate-supported-assessment", "pass", "assessment", "product-v2", [], "gate-report");
    f.e.goalRecovery(f.id, "gm", "finish-gate", { action: "finish", episode, evidence: [repaired, assessment], progress: true, rationale: "Accurate assessment and the separate observed same-purpose correction are both retained" });
    assert.equal(requirementState(f.get(), "gate-report").state, "satisfied");
    assert.equal(requirementState(f.get(), "objective").state, "unverified", "No unrelated delivery behavior is inferred");
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

for (const scope of ["stale-progress", "stale-nonprogress", "assessment-is-not-behavior-progress"] as const)
  test(`recovery finish refuses ${scope} transactionally and reuses its existing episode`, () => {
    const f = fixture(); try {
      f.e.goalCandidate(f.id, "gm", "baseline", "product-v1", "Actual baseline");
      const failed = f.observation("original-negative", "fail", "behavior");
      f.e.goalRecovery(f.id, "gm", "begin-scope", { action: "begin", requirement: "objective", classification: "defect", hypothesis: "The original behavior fails", change: "Observe one authorized successor repair", expected: "Fresh requirement/version/current-candidate/behavior evidence" });
      const episode = Object.keys(f.get().goal!.recoveries)[0]!;
      f.e.goalCandidate(f.id, "gm", "successor", "product-v2", "Actual successor candidate");
      const wrongPurpose = scope === "assessment-is-not-behavior-progress";
      const proof = f.observation("wrong-scope-proof", "pass", wrongPurpose ? "assessment" : "behavior", wrongPurpose ? "product-v2" : "product-v1");
      const before = f.get(), history = f.store.events(f.id);
      assert.throws(() => f.e.goalRecovery(f.id, "gm", "refuse-wrong-scope", { action: "finish", episode, evidence: [proof], progress: scope !== "stale-nonprogress", rationale: "Known wrong-scope proof must not finish the episode" }), /current candidate.*purpose|requirement.*current candidate.*purpose/i);
      assert.deepEqual(f.get(), before); assert.deepEqual(f.store.events(f.id), history);
      const proper = f.observation("fresh-correct-scope", "pass", "behavior", "product-v2", [failed]);
      f.e.goalRecovery(f.id, "gm", "finish-same-episode", { action: "finish", episode, evidence: [proper], progress: true, rationale: "Fresh correct-scope behavior explicitly resolves the exact baseline negative" });
      assert.equal(Object.keys(f.get().goal!.recoveries).length, 1);
      assert.equal(f.get().goal!.recoveries[episode]!.state, "finished");
      assert.equal(f.get().evidence[failed]!.result, "fail");
    } finally { f.store.close(); }
  });

test("recovery finish requires a declared observed candidate even for honest nonprogress", () => {
  const f = fixture(); try {
    f.e.goalRecovery(f.id, "gm", "begin-unregistered", { action: "begin", requirement: "objective", classification: "setup", hypothesis: "Known setup issue", change: "Make one bounded observation", expected: "An honest scoped nonprogress receipt" });
    const episode = Object.keys(f.get().goal!.recoveries)[0]!, proof = f.observation("unregistered-probe", "unverified", "assessment");
    const before = f.get();
    assert.throws(() => f.e.goalRecovery(f.id, "gm", "cannot-finish-unregistered", { action: "finish", episode, evidence: [proof], progress: false, rationale: "No current candidate has been declared" }), /current candidate.*purpose|requirement.*current candidate.*purpose/i);
    assert.deepEqual(f.get(), before);
    f.e.goalCandidate(f.id, "gm", "record-observed-baseline", "product-v1", "Actual identity of the retained unverified setup observation");
    f.e.goalRecovery(f.id, "gm", "finish-existing-nonprogress", { action: "finish", episode, evidence: [proof], progress: false, rationale: "Observed current candidate remains unverified; no behavior progress is claimed" });
    assert.equal(f.get().goal!.recoveries[episode]!.progress, false);
    assert.notEqual(requirementState(f.get(), "objective").state, "satisfied");
  } finally { f.store.close(); }
});
