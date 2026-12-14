import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { progressSignal } from "../src/progress.js";

function fixture() {
  const store = new Store(":memory:"), e = new Engine(store, () => 100, 10);
  const w = e.start("root", "/fixture", { source: "human", text: "Deliver the working prototype; own routine decisions and use Wizards for measurement ambiguity", interpretation: "Original delivery", constraints: "Preserve failures and criteria", acceptance: "The original behavior actually works" }, "start");
  const id = w.id, get = () => store.get(id)!;
  e.bind(id, Object.keys(w.dispatches)[0]!, "gm"); e.transitionDispatch(id, Object.keys(w.dispatches)[0]!, "started");
  e.plan(id, "gm", "plan", "plan", "plan-r1", "Observe, diagnose, repair actual behavior and verify without returning routine choices to the human");
  for (const d of Object.values(get().dispatches).filter(d => d.actor !== "gm")) {
    e.bind(id, d.id, d.actor); e.transitionDispatch(id, d.id, "started");
    e.reviewResult(id, d.actor, `review:${d.actor}`, d.reference!, "Controlled plan opportunity; no concern");
  }
  e.goalCandidate(id, "gm", "candidate", "product-v1", "Actual baseline");
  const observe = (key: string, requirement = "objective", result: "pass" | "fail" = "fail", purpose: "behavior" | "assessment" = "behavior") => {
    e.evidence(id, "gm", key, { artifact: "prototype", identity: get().goal!.candidate!, method: "Controlled engine observation", result, behavior: "Exact scoped observation; no native/product execution claimed", limits: "Engine fixture only", claims: [{ requirement, version: get().goal!.requirements[requirement]!.version, candidate: get().goal!.candidate!, purpose }] });
    return Object.values(get().evidence).at(-1)!.id;
  };
  return { store, e, id, get, observe };
}

test("an observed idle failure gets an actionable owner, then exactly one bounded factual Wizard assignment", () => {
  const f = fixture();
  try {
    const negative = f.observe("actual-failure");
    const first = f.e.ensureGoalProgress(f.id)!;
    assert.equal(first.goal!.progress!.action, "diagnose");
    assert.equal(Object.keys(first.assignments).length, 0);
    const second = f.e.ensureGoalProgress(f.id)!;
    const diagnostic = second.goal!.diagnoses!.objective!;
    const task = second.assignments[diagnostic.assignment]!, concern = second.concerns[diagnostic.concern]!;
    assert.equal(second.actors[task.actor]!.role, "wizard");
    assert.equal(task.owner, "gm"); assert.deepEqual(task.writes, []); assert.deepEqual(task.requirements, ["objective"]);
    assert.equal(concern.kind, "investigation"); assert.equal(concern.author, "gm");
    assert.deepEqual(concern.responses, [], "No fictitious advocate response");
    assert.ok(concern.evidence.includes(negative));
    assert.equal(task.state, "pending", "Preparation is not native admission or a completed diagnosis");
    assert.equal(second.goal!.outcome, "open");
    assert.deepEqual(second.goal!.policy, { perRequirement: 3, total: 12, nonprogress: 2 });
    assert.equal(Object.keys(second.goal!.recoveries).length, 0, "A read-only diagnosis does not fabricate a repair episode");
    for (let n = 0; n < 1000; n++) f.e.ensureGoalProgress(f.id);
    const settled = f.get();
    assert.equal(Object.keys(settled.assignments).length, 1);
    assert.equal(Object.keys(settled.concerns).length, 1);
    assert.equal(Object.values(settled.coordination!.decisions).filter(d => d.versions.at(-1)!.owner === "human").length, 0);
    assert.deepEqual(f.store.replay(f.id), settled);
    assert.equal(settled.evidence[negative]!.result, "fail");
    f.e.goalCandidate(f.id, "gm", "renamed-candidate", "product-v2", "A new name does not authorize another automatic investigation");
    for (let n = 0; n < 20; n++) f.e.ensureGoalProgress(f.id);
    assert.equal(Object.keys(f.get().assignments).length, 1);
  } finally { f.store.close(); }
});

test("initial or merely idle work without a negative observation does not manufacture an investigation", () => {
  const f = fixture();
  try {
    f.e.ensureGoalProgress(f.id);
    const before = f.get().sequence;
    for (let n = 0; n < 1000; n++) f.e.ensureGoalProgress(f.id);
    assert.equal(f.get().sequence, before);
    assert.equal(Object.keys(f.get().assignments).length, 0);
  } finally { f.store.close(); }
});

for (const fence of ["stopped", "closed", "pending-human", "unknown-native", "background"] as const)
  test(`goal progress cannot bypass ${fence}`, () => {
    const f = fixture();
    try {
      f.observe("baseline");
      f.store.change(f.id, `fence:${fence}`, w => {
        if (fence === "stopped" || fence === "closed") w!.state = fence;
        if (fence === "pending-human") w!.humanInputs["new-source"] = { text: "Unclassified original instruction", state: "pending" };
        if (fence === "unknown-native") Object.values(w!.dispatches)[0]!.state = "uncertain";
        if (fence === "background") w!.background.shell = { sessionID: "gm", kind: "shell" };
        return w!;
      });
      const before = f.get(), history = f.store.events(f.id);
      for (let n = 0; n < 100; n++) assert.equal(f.e.ensureGoalProgress(f.id), undefined);
      assert.deepEqual(f.get(), before); assert.deepEqual(f.store.events(f.id), history);
    } finally { f.store.close(); }
  });

test("a precise external wait leaves the aggregate unfinished without repeated reviews, while independent work still gets an owner", () => {
  const f = fixture();
  try {
    f.e.goalRequirement(f.id, "gm", "device", { key: "device", text: "Actual device observation", criterion: "Real device report supplied", purpose: "behavior", required: true, dependencies: [] });
    f.e.goalWait(f.id, "gm", "wait", { action: "wait", requirement: "device", kind: "external", owner: "external report supplier", condition: "Actual report is supplied", reason: "No report exists" });
    assert.equal(progressSignal(f.get()), undefined);
    f.e.goalRequirement(f.id, "gm", "independent", { key: "technical-assessment", text: "Independently assess current formula", criterion: "Accurate formula finding, including failure", purpose: "assessment", required: true, dependencies: [] });
    assert.equal(progressSignal(f.get())!.requirement, "technical-assessment");
    f.observe("supported-assessment", "technical-assessment", "pass", "assessment");
    assert.equal(progressSignal(f.get()), undefined);
    assert.equal(f.get().state, "active"); assert.equal(f.get().goal!.outcome, "waiting");
    assert.equal(f.get().acceptedArtifact, undefined);
  } finally { f.store.close(); }
});

test("fresh Wizard diagnosis must match the failed requirement and be explicitly adopted before further recovery", () => {
  const f = fixture();
  try {
    f.observe("baseline");
    for (let n = 0; n < 2; n++) {
      f.e.goalRecovery(f.id, "gm", `episode:${n}`, { action: "begin", requirement: "objective", classification: "measurement", hypothesis: "The current procedure may not distinguish the causes", change: "Inspect a bounded source observation", expected: "Evidence distinguishes the cause" });
      const episode = Object.keys(f.get().goal!.recoveries).at(-1)!;
      const proof = f.observe(`inconclusive-probe:${n}`, "objective", "pass", "assessment");
      f.e.goalRecovery(f.id, "gm", `finish:${n}`, { action: "finish", episode, evidence: [proof], progress: false, rationale: "The bounded observation is accurately recorded but does not yet distinguish the cause" });
    }
    const attempt = (key: string) => f.e.goalRecovery(f.id, "gm", key, { action: "begin", requirement: "objective", classification: "measurement", hypothesis: "Use the independently established diagnosis", change: "Correct the measurement before any product repair", expected: "Original criterion can be assessed correctly" });
    assert.throws(() => attempt("without-diagnosis"), /Wizard/);
    f.e.goalRequirement(f.id, "gm", "unrelated", { key: "unrelated", text: "Unrelated check", criterion: "Unrelated observation", purpose: "assessment", required: false, dependencies: [] });
    const diagnose = (key: string, requirement: string) => {
      f.e.investigate(f.id, "gm", key, { kind: "investigation", property: `Question for ${requirement}`, claim: "A concrete source ambiguity needs independent diagnosis", evidence: [], resolution: "Source evidence identifies the cause", reopen: "New evidence contradicts it" });
      const concern = Object.values(f.get().concerns).at(-1)!;
      f.e.assign(f.id, "gm", key + ":assignment", { role: "wizard", objective: "Independently diagnose this concrete ambiguity", boundaries: "Read-only", acceptance: "Matching requirement-bound findings", dependencies: [], writes: [], requirements: [requirement], dispute: concern.id });
      const task = Object.values(f.get().assignments).at(-1)!, dispatch = Object.values(f.get().dispatches).find(d => d.actor === task.actor)!;
      const sid = "wizard-" + key;
      f.e.bind(f.id, dispatch.id, sid); f.e.transitionDispatch(f.id, dispatch.id, "started");
      f.e.evidence(f.id, sid, key + ":proof", { artifact: "measurement procedure", identity: "product-v1", method: "Independent controlled source diagnosis", result: "pass", behavior: "The procedure omitted the distinguishing question before revealing labels", limits: "Engine fixture, not a real model observation", claims: [{ requirement, version: 1, candidate: "product-v1", purpose: "assessment" }] });
      const proof = Object.values(f.get().evidence).at(-1)!.id;
      f.e.result(f.id, sid, key + ":result", task.id, "Concrete source diagnosis with limits", [proof]);
      f.e.acceptAssignment(f.id, "gm", key + ":accepted", task.id);
      return concern.id;
    };
    const unrelated = diagnose("unrelated-wizard", "unrelated");
    f.e.dispose(f.id, "gm", "unrelated-adoption", unrelated, "evidence", "Supported but unrelated findings");
    assert.throws(() => attempt("unrelated-cannot-unlock"), /Wizard/);
    const relevant = diagnose("relevant-wizard", "objective");
    assert.throws(() => attempt("unadopted-cannot-unlock"), /Wizard/);
    f.e.dispose(f.id, "gm", "adopted-current-diagnosis", relevant, "evidence", "Adopt the matching independent diagnosis; preserve the criterion and test the corrected procedure");
    attempt("third-episode");
    assert.equal(Object.keys(f.get().goal!.recoveries).length, 3);
    assert.ok(Object.values(f.get().evidence).some(e => e.result === "fail"));
  } finally { f.store.close(); }
});

test("an optional wait cannot hide original delivery, and a known root defect still gets an owner beside a required wait", () => {
  const f = fixture();
  try {
    f.e.goalRequirement(f.id, "gm", "optional-study", { key: "study", text: "Optional device study", criterion: "Actual report", purpose: "behavior", required: false, dependencies: [] });
    f.e.goalWait(f.id, "gm", "optional-wait", { action: "wait", requirement: "study", kind: "external", owner: "Report supplier", condition: "Actual report arrives", reason: "Not supplied" });
    assert.equal(progressSignal(f.get())!.requirement, "objective");
    f.e.goalRequirement(f.id, "gm", "required-device", { key: "device", text: "Required device study", criterion: "Actual required-device observation", purpose: "behavior", required: true, dependencies: [] });
    f.e.goalWait(f.id, "gm", "required-wait", { action: "wait", requirement: "device", kind: "external", owner: "Report supplier", condition: "Actual report arrives", reason: "Not supplied" });
    assert.equal(progressSignal(f.get()), undefined);
    f.observe("independent-root-defect");
    assert.equal(progressSignal(f.get())!.requirement, "objective");
  } finally { f.store.close(); }
});

test("an unfinished child recovery gets exact evidence guidance before an unverified aggregate", () => {
  const f = fixture();
  try {
    f.e.goalRequirement(f.id, "gm", "ui", { key: "ui", text: "Working ordinary UI", criterion: "Actual UI passes", purpose: "behavior", required: true, dependencies: [] });
    f.observe("failed-ui", "ui");
    f.e.goalRecovery(f.id, "gm", "repair-ui", { action: "begin", requirement: "ui", classification: "defect", hypothesis: "A real scoped UI defect is observed", change: "Correct its bounded source after diagnosis", expected: "Fresh UI evidence distinguishes repair" });
    const episode = Object.keys(f.get().goal!.recoveries)[0]!;
    f.e.evidence(f.id, "gm", "component-only", { artifact: "UI component", identity: "component-r2", method: "Controlled component check", result: "pass", behavior: "Component check passes without claiming integrated delivery", limits: "Supporting component history" });
    const component = Object.values(f.get().evidence).at(-1)!.id, before = f.get();
    assert.throws(() => f.e.goalRecovery(f.id, "gm", "cannot-finish-unbound", { action: "finish", episode, evidence: [component], progress: true, rationale: "Attempted to substitute an unbound component" }), /ui@1.*Component evidence without claims.*fresh permitted check.*existing episode/);
    assert.deepEqual(f.get(), before, "The failed validation must not mutate or relabel history");
    const signal = progressSignal(f.get())!;
    assert.equal(signal.requirement, "ui");
    assert.match(signal.next, /fresh permitted check.*claims.*exact requirement\/version\/current candidate\/purpose/);
    assert.ok(signal.next.includes(episode));
    assert.match(signal.next, /finish this existing episode/i);
    assert.equal(Object.keys(f.get().goal!.recoveries).length, 1);
    assert.equal(f.get().evidence[component]!.claims, undefined);
    const observation = f.observe("fresh-scope-observation", "ui", "pass", "assessment");
    f.e.goalRecovery(f.id, "gm", "finish-ui-nonprogress", { action: "finish", episode, evidence: [observation], progress: false, rationale: "Fresh diagnosis is accurate but does not claim that the product is repaired" });
    assert.equal(f.get().goal!.recoveries[episode]!.progress, false);
    assert.equal(f.get().goal!.outcome, "open");
  } finally { f.store.close(); }
});

test("satisfied claims still require finishing their existing recovery before finalization", () => {
  const f = fixture();
  try {
    const negative = f.observe("failed-baseline");
    f.e.goalRecovery(f.id, "gm", "repair", { action: "begin", requirement: "objective", classification: "defect", hypothesis: "The actual baseline fails its original criterion", change: "Perform one authorized repair", expected: "The original behavioral gate passes" });
    const episode = Object.keys(f.get().goal!.recoveries)[0]!;
    f.e.evidence(f.id, "gm", "fresh-integrated-pass", { artifact: "prototype", identity: "product-v1", method: "Fresh controlled observation after bounded repair", result: "pass", behavior: "The original gate passes in this engine fixture", limits: "No real UI claim", claims: [{ requirement: "objective", version: 1, candidate: "product-v1", purpose: "behavior", resolves: [negative] }] });
    const proof = Object.values(f.get().evidence).at(-1)!.id;
    assert.equal(progressSignal(f.get())!.action, "diagnose");
    assert.ok(progressSignal(f.get())!.next.includes(episode));
    f.e.goalRecovery(f.id, "gm", "finish", { action: "finish", episode, evidence: [proof], progress: true, rationale: "Fresh scoped evidence passes and explicitly resolves the original negative" });
    assert.equal(progressSignal(f.get())!.action, "finalize");
    assert.equal(f.get().evidence[negative]!.result, "fail");
  } finally { f.store.close(); }
});
