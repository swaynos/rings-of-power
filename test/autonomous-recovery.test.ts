import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { actorMode } from "../src/native-lifecycle.js";

function fixture(directory = "/fixture") {
  const store = new Store(":memory:");
  const engine = new Engine(store);
  const w = engine.start("root", directory, { source: "human", text: "Deliver the report", interpretation: "Deliver", constraints: "No push", acceptance: "Verified report" }, "start");
  engine.bind(w.id, Object.keys(w.dispatches)[0]!, "gm");
  engine.transitionDispatch(w.id, Object.keys(w.dispatches)[0]!, "started");
  engine.plan(w.id, "gm", "plan", "plan", "v1", "Review plan");
  const task = (key: string, writes: string[], decisions: unknown[] = []) => {
    engine.assign(w.id, "gm", key, { role: "worker", objective: key, boundaries: "Bounded", acceptance: "Pass", dependencies: [], writes, decisions } as any);
    return Object.values(store.get(w.id)!.assignments).at(-1)!;
  };
  return { store, engine, api: engine as any, id: w.id, task, get: () => store.get(w.id)! };
}
const decision = { key: "statement-7", question: "Which rule?", owner: "human", reason: "Explicit user criterion", paths: ["docs/protocol.md"], options: [{ label: "Comprehension", description: "No blocking defect" }, { label: "Literal", description: "No glitch" }] };

test("only one durable question claim exists and a reported child does not fence GM", () => {
  const f = fixture();
  try {
    f.api.decisionOpen(f.id, "gm", "open", decision);
    const d = Object.values((f.get() as any).coordination.decisions)[0] as any;
    f.api.questionBegin(f.id, "root", "ask", d.id, 1, { sessionID: "root", messageID: "m", callID: "c" });
    assert.throws(() => f.api.questionBegin(f.id, "root", "duplicate", d.id, 1, { sessionID: "root", messageID: "m2", callID: "c2" }), /already|pending|unknown/i);
    assert.throws(() => f.api.questionBegin(f.id, "gm", "gm-ask", d.id, 1, {}), /role|Ash/i);
    const t = f.task("independent-verification", ["checks"]);
    const dispatch = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.engine.bind(f.id, dispatch.id, "worker");
    f.engine.transitionDispatch(f.id, dispatch.id, "started");
    f.engine.evidence(f.id, "worker", "proof", { artifact: "checks", identity: "checks-v1", method: "test", result: "pass", behavior: "Independent", limits: "" });
    f.engine.result(f.id, "worker", "result", t.id, "Passed", Object.keys(f.get().evidence));
    assert.equal(actorMode(f.get(), "gm"), "active");
    f.engine.acceptAssignment(f.id, "gm", "accept", t.id);
    assert.equal(f.get().assignments[t.id]!.state, "accepted");
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("pending and obsolete decision versions cannot commission dependent changes", () => {
  const f = fixture();
  try {
    f.api.decisionOpen(f.id, "gm", "open", { ...decision, owner: "gm" });
    const d = Object.values((f.get() as any).coordination.decisions)[0] as any;
    const ref = [{ decision: d.id, version: 1 }];
    assert.throws(() => f.task("premature", ["docs/protocol.md"], ref), /decision/i);
    f.api.decisionResolve(f.id, "gm", "resolve", d.id, 1, "Comprehension", "Within objective");
    const t = f.task("dependent", ["docs/protocol.md"], ref);
    f.api.decisionReopen(f.id, "gm", "reopen", d.id, 1, "New evidence changes criterion");
    assert.equal(f.get().assignments[t.id]!.state, "stale");
    assert.throws(() => f.task("stale-change", ["docs/protocol.md"], ref), /decision/i);
    assert.throws(() => f.api.decisionOpen(f.id, "gm", "alias", { ...decision, key: "renamed-question" }), /overlap|existing/i);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("rework cannot silently change write scope and validated changes check existing reservations", () => {
  const f = fixture();
  try {
    const original = f.task("first", ["evidence/one"]);
    const d = Object.values(f.get().dispatches).find(d => d.actor === original.actor)!;
    f.engine.bind(f.id, d.id, "one"); f.engine.transitionDispatch(f.id, d.id, "started");
    f.engine.result(f.id, "one", "blocked", original.id, "Missing dependency", []);
    const replacement = f.task("replacement", ["evidence/two"]);
    const rd = Object.values(f.get().dispatches).find(d => d.actor === replacement.actor)!;
    f.engine.bind(f.id, rd.id, "two"); f.engine.transitionDispatch(f.id, rd.id, "started");
    f.engine.result(f.id, "two", "fail", replacement.id, "Setup failed", []);
    assert.throws(() => (f.engine.rework as any)(f.id, "gm", "conflict", replacement.id, "Use evidence/one", { writes: ["evidence/one"] }), /conflict/i);
    (f.engine.rework as any)(f.id, "gm", "valid-rework", replacement.id, "New attempt", { writes: ["evidence/three"] });
    assert.deepEqual(f.get().assignments[replacement.id]!.writes, ["evidence/three"]);
    assert.equal((f.get().assignments[replacement.id] as any).scopeVersion, 2);
  } finally { f.store.close(); }
});

test("GM can register an execution investigation without manufacturing a Three concern", () => {
  const f = fixture();
  try {
    f.api.investigate(f.id, "gm", "intake", { property: "correctness", claim: "Which checker applies?", evidence: [], resolution: "Inspect versioned checker", reopen: "New checker evidence", kind: "investigation" });
    const c = Object.values(f.get().concerns)[0]!;
    f.engine.assign(f.id, "gm", "wizard", { role: "wizard", objective: "Resolve checker", boundaries: "Read only", acceptance: "Supported recommendation", dependencies: [], writes: [], dispute: c.id });
    assert.equal(Object.values(f.get().actors).filter(a => a.role === "wizard").length, 1);
    assert.throws(() => f.engine.assign(f.id, "gm", "duplicate", { role: "wizard", objective: "Repeat", boundaries: "Read", acceptance: "Proof", dependencies: [], writes: [], dispute: c.id }), /active Wizard/);
  } finally { f.store.close(); }
});

test("superseded failed assignments retain failures and require an accepted replacement", () => {
  const f = fixture();
  try {
    const old = f.task("failed", ["old"]);
    const od = Object.values(f.get().dispatches).find(d => d.actor === old.actor)!;
    f.engine.bind(f.id, od.id, "old-worker"); f.engine.transitionDispatch(f.id, od.id, "started");
    f.engine.result(f.id, "old-worker", "failed-report", old.id, "Missing axe", []);
    const next = f.task("successful-replacement", ["new"]);
    f.api.supersede(f.id, "gm", "supersede", old.id, next.id, "Same verification obligation");
    assert.match(f.get().assignments[old.id]!.report!, /Missing axe/);
    assert.throws(() => f.engine.plan(f.id, "gm", "early", "acceptance", "result", "Accept"), /outcomes|accepted/i);
    const nd = Object.values(f.get().dispatches).find(d => d.actor === next.actor)!;
    f.engine.bind(f.id, nd.id, "new-worker"); f.engine.transitionDispatch(f.id, nd.id, "started");
    f.engine.evidence(f.id, "new-worker", "pass", { artifact: "new", identity: "result", method: "test", result: "pass", behavior: "Verified", limits: "" });
    f.engine.result(f.id, "new-worker", "pass-report", next.id, "Passed", Object.keys(f.get().evidence));
    f.engine.acceptAssignment(f.id, "gm", "accept", next.id);
    f.engine.plan(f.id, "gm", "ready", "acceptance", "result", "Accept");
    assert.equal((f.get().assignments[old.id] as any).supersededBy, next.id);
  } finally { f.store.close(); }
});


test("native answers retain exact input and identity; interrupted intent cannot be replayed", async () => {
  const { answerReceipt, decisionVersion, questionInput } = await import("../src/decisions.js");
  const f = fixture();
  try {
    f.api.decisionOpen(f.id, "gm", "open", decision);
    const id = "decision-statement-7", origin = { sessionID: "root", messageID: "message", callID: "call" };
    f.api.questionBegin(f.id, "root", "ask", id, 1, origin);
    const input = questionInput(decisionVersion(f.get(), id));
    assert.throws(() => answerReceipt(origin, input, { content: 'User selected Literal' }), /Native question/);
    const receipt = answerReceipt(origin, input, { answers: [["Comprehension"]] });
    const count = f.store.events(f.id).length;
    assert.throws(() => f.api.questionSettle(f.id, "root", "bad", id, 1, { ...receipt, answers: [["Literal"]] }), /hash/);
    assert.equal(f.store.events(f.id).length, count);
    f.api.questionSettle(f.id, "root", "answer", id, 1, receipt);
    assert.equal(decisionVersion(f.get(), id).answer, "Comprehension");
    assert.deepEqual(decisionVersion(f.get(), id).receipt, receipt);
    assert.throws(() => f.api.questionBegin(f.id, "root", "repeat", id, 1, origin), /already/);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("explicit additive upgrade preserves historical events, identities and Stop, and is idempotent", () => {
  const f = fixture();
  try {
    f.store.change(f.id, "historical-contract", w => { delete w!.coordination; return w!; });
    assert.throws(() => f.api.upgradeCoordination(f.id, "root", "unsafe-upgrade"), /stopped/);
    f.engine.stop(f.id, "stop");
    const before = f.get(), events = f.store.events(f.id);
    assert.throws(() => f.api.upgradeCoordination(f.id, "gm", "not-human"), /original Ash/);
    f.api.upgradeCoordination(f.id, "root", "upgrade");
    assert.deepEqual(f.get().actors, before.actors);
    assert.equal(f.get().state, "stopped");
    assert.deepEqual(f.store.events(f.id).slice(0, events.length), events);
    assert.deepEqual(f.store.replay(f.id), f.get());
    const after = f.get(); f.api.upgradeCoordination(f.id, "root", "repeat-upgrade"); assert.deepEqual(f.get(), after);
  } finally { f.store.close(); }
});

test("artifact admission rejects Ash edits, paths outside scope and pending decision changes", async () => {
  const { assertArtifactWrite } = await import("../src/decisions.js");
  const f = fixture();
  try {
    const task = f.task("writer", ["docs/protocol.md"]);
    const d = Object.values(f.get().dispatches).find(d => d.actor === task.actor)!;
    f.engine.bind(f.id, d.id, "writer"); f.engine.transitionDispatch(f.id, d.id, "started");
    assertArtifactWrite(f.get(), task.actor, ["/fixture/docs/protocol.md"]);
    assert.throws(() => assertArtifactWrite(f.get(), "ash", ["docs/protocol.md"]), /assignment/);
    assert.throws(() => assertArtifactWrite(f.get(), task.actor, ["../outside"]), /scope/);
    f.api.decisionOpen(f.id, "gm", "pending", decision);
    assert.throws(() => assertArtifactWrite(f.get(), task.actor, ["docs/protocol.md"]), /assignment|decision/);
  } finally { f.store.close(); }
});


test("post-commit native question admission belongs only to the invocation that claimed intent", () => {
  const f = fixture();
  try {
    f.api.decisionOpen(f.id, "gm", "open", decision);
    const origin = { sessionID: "root", messageID: "message", callID: "call" };
    const first = f.api.questionClaim(f.id, "root", "same-intent", "decision-statement-7", 1, origin);
    const duplicate = f.api.questionClaim(f.id, "root", "same-intent", "decision-statement-7", 1, origin);
    assert.equal(first.applied, true);
    assert.equal(duplicate.applied, false, "idempotent storage return must never reopen a native dialog");
  } finally { f.store.close(); }
});


test("receipt recovery accepts native metadata after interruption but rejects prose, wrong identity and tampering", async () => {
  const { answerReceipt, receiptFromNativePart } = await import("../src/decisions.js");
  const origin = { sessionID: "root", messageID: "message", callID: "call" };
  const input = { questions: [{ header: "Historic", question: "Final rule, replaces both earlier choices?", options: decision.options }] };
  const receipt = answerReceipt(origin, input, { answers: [["Comprehension"]] });
  const legacy = { type: "tool", name: "question", id: "call", state: { status: "completed", input, metadata: { answers: [["Comprehension"]] } } };
  assert.deepEqual(receiptFromNativePart(legacy, origin), receipt);
  const progress = { type: "tool", name: "rings_decision_ask", id: "call", state: { status: "error", metadata: { ringsDecisionAnswer: receipt } } };
  assert.deepEqual(receiptFromNativePart(progress, origin), receipt);
  assert.throws(() => receiptFromNativePart({ ...legacy, name: "message" }, origin), /identity/);
  assert.throws(() => receiptFromNativePart(legacy, { ...origin, callID: "other" }), /identity/);
  assert.throws(() => receiptFromNativePart({ ...progress, state: { status: "error", metadata: { ringsDecisionAnswer: { ...receipt, messageID: "forged" } } } }, origin), /provenance/);
  assert.throws(() => receiptFromNativePart({ ...legacy, state: { status: "completed", content: [{ type: "text", text: 'User chose Comprehension' }] } }, origin), /Native question/);
});


test("only typed cancellation/permission denial is a known question cancellation", async () => {
  const { questionFailureStatus } = await import("../src/decisions.js");
  assert.equal(questionFailureStatus({ _tag: "QuestionTool.CancelledError" }), "cancelled");
  assert.equal(questionFailureStatus({ _tag: "Tool.Error", error: { _tag: "Permission.BlockedError" } }), "cancelled");
  assert.equal(questionFailureStatus(new Error("User says cancelled")), "unknown");
  assert.equal(questionFailureStatus({ _tag: "TimeoutError" }), "unknown");
});


test("rephrasing the key cannot repeat the same normalized question without protected paths", () => {
  const f = fixture();
  try {
    f.api.decisionOpen(f.id, "gm", "first", { ...decision, paths: [] });
    assert.throws(() => f.api.decisionOpen(f.id, "gm", "renamed", { ...decision, key: "another", paths: [], question: "  WHICH   RULE?  " }), /existing/);
  } finally { f.store.close(); }
});


test("authority reports effective Stop and exact role actions rather than inventing a parent fence", async () => {
  const { authority } = await import("../src/native-lifecycle.js");
  const f = fixture();
  try {
    assert.equal(authority(f.get(), "gm").mode, "active");
    assert.ok(authority(f.get(), "gm").actions.includes("supersede"));
    f.engine.stop(f.id, "stop");
    assert.equal(authority(f.get(), "ash").mode, "readonly");
    assert.equal(authority(f.get(), "gm").mode, "fenced");
    assert.ok(!authority(f.get(), "gm").actions.includes("rework"));
  } finally { f.store.close(); }
});


test("artifact boundaries resolve directory aliases and deny dangling symlinks before native edits", async () => {
  const { mkdtempSync, mkdirSync, symlinkSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { assertArtifactWrite } = await import("../src/decisions.js");
  const base = mkdtempSync(join(tmpdir(), "rings-physical-scope-"));
  const project = join(base, "project"), outside = join(base, "outside");
  mkdirSync(project); mkdirSync(join(project, "inside")); mkdirSync(outside);
  symlinkSync(outside, join(project, "inside", "escape"));
  symlinkSync(join(outside, "missing.txt"), join(project, "inside", "dangling"));
  const f = fixture(project);
  try {
    const t = f.task("scoped-writer", ["inside"]);
    const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.engine.bind(f.id, d.id, "writer"); f.engine.transitionDispatch(f.id, d.id, "started");
    assertArtifactWrite(f.get(), t.actor, ["inside/good.txt"]);
    assert.throws(() => assertArtifactWrite(f.get(), t.actor, ["inside/escape/new.txt"]), /scope/);
    assert.throws(() => assertArtifactWrite(f.get(), t.actor, ["inside/dangling"]));
    assert.throws(() => assertArtifactWrite(f.get(), t.actor, ["inside/dangling/child"]));
  } finally { f.store.close(); rmSync(base, { recursive: true, force: true }); }
});
