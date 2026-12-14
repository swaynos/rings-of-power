import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { contentHash, handoffCapsule, type GoalActivation } from "../src/continuity.js";
import type { Workflow } from "../src/schema.js";

const plan = "Full plan: serve the retained prototype; use a Wizard to distinguish a labels-off measurement defect from a product defect; preserve Comprehension-blocking defects; verify the actual UI.";
const activation = (id = "native-goal-1"): GoalActivation => ({ controller: "opencode.goal", root: "ses_root", id, objective: "Deliver the original working prototype, not another plan", boot: "private-test-boot", updatedAt: 100, observedAt: 101 });
const input = { kind: "delivery" as const, interpretation: "The working prototype", constraints: "Preserve all prior evidence and settled criterion; no new human rubric gate", acceptance: "The original UI works and independently observed checks pass" };
function fixture() {
  const store = new Store(":memory:"), engine = new Engine(store);
  const w = engine.start("ses_root", "/fixture", { kind: "assessment", source: "msg_original", text: "Review and plan only", interpretation: "Planning assessment", constraints: "No implementation during this assessment", acceptance: "Accurate full plan", references: [{ source: "msg_full_plan", text: plan, sha256: contentHash(plan) }] }, "original");
  const dispatch = Object.values(w.dispatches)[0]!;
  engine.bind(w.id, dispatch.id, "ses_original_gm"); engine.transitionDispatch(w.id, dispatch.id, "started");
  engine.decisionOpen(w.id, "ses_original_gm", "criterion", { key: "criterion", owner: "gm", question: "Which retained criterion governs the demonstration?", options: [{ label: "Comprehension-blocking defects", description: "Fix genuine inability to understand the flow, not cosmetic preferences" }], reason: "Controlled settled-decision fixture, not a human approval", paths: ["prototype"] });
  engine.decisionResolve(w.id, "ses_original_gm", "settled-criterion", "decision-criterion", 1, "Comprehension-blocking defects", "The original test criterion is retained");
  const before = store.change(w.id, "private-plan-accepted", state => {
    state!.state = "closed"; state!.acceptedArtifact = "plan-r1"; state!.goal!.outcome = "succeeded";
    for (const d of Object.values(state!.dispatches)) d.state = "cancelled";
    for (const m of Object.values(state!.messages)) m.state = "cancelled";
    return state!;
  });
  return { store, engine, before };
}

test("linked execution keeps the original interface, complete plan, decisions and exact predecessor history", () => {
  const { store, engine, before } = fixture();
  try {
    const history = store.events(before.id);
    const next = engine.startLinked(before.root, before.directory, activation(), input, []);
    assert.notEqual(next.id, before.id);
    assert.equal(next.root, before.root); assert.equal(next.state, "active"); assert.equal(next.goal!.kind, "delivery");
    assert.equal(next.goal!.requirements.objective!.text, activation().objective);
    assert.deepEqual(next.coordination, before.coordination);
    const ref = next.objectives[0]!.references![0]!, capsule = JSON.parse(ref.text) as { predecessor: Workflow };
    assert.equal(ref.sha256, contentHash(ref.text));
    assert.deepEqual(capsule.predecessor, before);
    assert.ok(ref.text.includes(plan));
    assert.deepEqual(store.get(before.id), before); assert.deepEqual(store.events(before.id), history);
    assert.equal(store.forSession(before.root)!.id, next.id);
    assert.equal(store.forSession("ses_original_gm")!.id, before.id, "Historical participants remain fenced in their own closed council");
    assert.equal(Object.keys(next.dispatches).length, 1);
    assert.deepEqual(store.replay(next.id), next);
    const duplicate = engine.startLinked(before.root, before.directory, activation(), { ...input, acceptance: "An attempted different acceptance must not replace the existing goal" }, []);
    assert.deepEqual(duplicate, next);
    assert.equal(store.list().length, 2); assert.equal(store.events(next.id).length, 1);
  } finally { store.close(); }
});

test("scope audits of closed ancestors cannot steal the original-root route from the execution", () => {
  const { store, engine, before } = fixture();
  try {
    const next = engine.startLinked(before.root, before.directory, activation(), input, []);
    store.change(before.id, "status-scope:controlled", w => { w!.rootStatus = { epoch: "controlled", terminalSequence: 0, orphaned: {} }; return w!; });
    assert.equal(store.forSession(before.root)!.id, next.id);
    assert.deepEqual(store.get(next.id), next);
    assert.equal(store.get(before.id)!.state, "closed");
    assert.deepEqual(store.replay(before.id), store.get(before.id));
  } finally { store.close(); }
});

for (const blocker of ["active", "stopped", "background", "cancellation", "pending", "starting", "uncertain", "sending", "different-root", "different-location", "reference-hash", "old-writer"] as const)
  test(`linked execution refuses ${blocker} without mutation or a replacement native admission`, () => {
    const { store, engine, before } = fixture();
    try {
      if (["active", "stopped", "background", "cancellation", "pending", "starting", "uncertain", "sending"].includes(blocker)) store.change(before.id, `blocker:${blocker}`, w => {
        if (blocker === "active" || blocker === "stopped") w!.state = blocker;
        else if (blocker === "background") w!.background.job = { sessionID: "ses_original_gm", kind: "shell" };
        else if (blocker === "cancellation") w!.cancellations.ses_original_gm = "unconfirmed";
        else if (blocker === "sending") Object.values(w!.messages)[0]!.state = "sending";
        else Object.values(w!.dispatches)[0]!.state = blocker as "pending" | "starting" | "uncertain";
        return w!;
      });
      if (blocker === "old-writer") store.db.prepare("UPDATE contract SET version=1").run();
      const snapshot = store.get(before.id)!, history = store.events(before.id);
      assert.throws(() => engine.startLinked(before.root, blocker === "different-location" ? "/other" : before.directory,
        blocker === "different-root" ? { ...activation(), root: "ses_other" } : activation(), input,
        blocker === "reference-hash" ? [{ source: "plan", text: plan, sha256: "0".repeat(64) }] : []));
      assert.deepEqual(store.get(before.id), snapshot); assert.deepEqual(store.events(before.id), history);
      assert.equal(store.list().length, 1); assert.equal(store.forSession(before.root)!.id, before.id);
    } finally { store.close(); }
  });

test("invalid source and oversized full context are rejected rather than promoted or silently truncated", () => {
  const { store, before } = fixture();
  try {
    assert.throws(() => handoffCapsule(before, { ...activation(), controller: "participant-prose" as "opencode.goal" }, []), /Unverified/);
    assert.throws(() => handoffCapsule(before, activation(), [{ source: "full-plan", text: "x".repeat(2 * 1024 * 1024), sha256: contentHash("x".repeat(2 * 1024 * 1024)) }]), /never truncate/);
    assert.equal(store.list().length, 1); assert.equal(store.get(before.id)!.state, "closed");
  } finally { store.close(); }
});
