import test from "node:test";
import assert from "node:assert/strict";
import { Engine, stable } from "./procedural-engine.js";
import { Store } from "../src/store.js";
import { envelopeContentHash, type Workflow } from "../src/schema.js";

const correction = "Verify alpha.json only. Do not verify beta.json or a combined sum. Preserve read-only constraints.";
const operation = "correct-alpha-only";
function setup() {
  const store = new Store(":memory:"); const engine = new Engine(store, () => 100, 10);
  const initial = engine.start("root", "/fixture", { source: "human-original", text: "Verify alpha and beta and their combined sum", interpretation: "Read-only verification", constraints: "No artifact edits, shell, commits, or external services", acceptance: "Independently checked sums with exact content evidence" }, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const bind = (actor: string) => { const d = Object.values(get().dispatches).find(d => d.actor === actor && d.state === "pending")!; engine.bind(id, d.id, actor); engine.transitionDispatch(id, d.id, "started"); };
  bind("gm"); engine.plan(id, "gm", "plan-1", "plan", "both-files-plan-v1", "Inspect the original verification plan");
  for (const p of ["nenya", "vilya", "narya"]) { bind(p); const r = Object.values(get().reviews).find(r => r.perspective === p)!; engine.reviewResult(id, p, `plan-1:${p}`, r.id, "Inspected the original plan"); }
  const assign = (key: string, role: "worker" | "owner" = "worker", caller = "gm", writes: string[] = []) => {
    engine.assign(id, caller, key, { role, objective: key, boundaries: "Only declared scope; preserve artifacts", acceptance: "Current passing evidence and a typed result", dependencies: [], writes });
    const t = Object.values(get().assignments).at(-1)!; bind(t.actor); return t;
  };
  const notice = (actor: string) => get().messages[`message-${stable(operation, "ash", actor)}`]!;
  const correct = (affected: string[] | "all" = "all") => engine.correct(id, operation, "human-alpha-only", correction, affected);
  const confirm = () => store.change(id, "verified-old-native-quiescence", w => { for (const sid of Object.keys(w!.cancellations)) w!.cancellations[sid] = "confirmed"; return w!; });
  const proof = (actor: string, key: string, identity = key) => { engine.evidence(id, actor, key, { artifact: "alpha.json", identity, method: "Direct read and independent arithmetic", result: "pass", behavior: "Observed [4,7,9], sum 20 equals expectedSum 20", limits: "Current alpha snapshot only; superseded beta activity is not evidence" }); return Object.keys(get().evidence).at(-1)!; };
  return { store, engine, id, get, bind, assign, notice, correct, confirm, proof };
}

test("the correction event atomically stores an invalidated worker notice as cancelled, retaining exact source, IDs and immutable payload", () => {
  const f = setup(); try {
    const old = f.assign("Old both-files verification"); const before = f.get(); const count = f.store.events(f.id).length;
    f.correct();
    assert.equal(f.store.events(f.id).length, count + 1, "classification is not a second repair transaction");
    const committed = JSON.parse(f.store.events(f.id).at(-1)!.body) as Workflow; const m = f.notice(old.actor);
    assert.equal(committed.assignments[old.id]!.state, "stale"); assert.equal(committed.cancellations[old.actor], "pending");
    assert.equal(committed.messages[m.id]!.state, "cancelled", "the committed event never exposes a pending notice for superseded native work");
    assert.equal(m.from, "ash"); assert.equal(m.to, old.actor); assert.equal(m.kind, "human-correction"); assert.equal(m.revision, 2);
    assert.equal(m.text, `Objective revision 2 changed. Read rings.status before further work. Source human-alpha-only: ${correction}`);
    assert.equal(m.nativeID, `msg_${stable(f.id, m.id)}`); assert.equal(m.contentHash, envelopeContentHash(m));
    assert.match(m.error!, /not-delivered.*superseded assignment/); assert.ok(m.error!.includes(old.id));
    assert.equal(f.get().objectives.at(-1)!.source, "human-alpha-only"); assert.equal(f.get().objectives.at(-1)!.text, correction);
    for (const previous of Object.values(before.messages)) if (previous.state === "delivered") assert.deepEqual(f.get().messages[previous.id], previous);
    const gm = f.notice("gm"); assert.equal(gm.state, "pending"); assert.ok(gm.text.includes(old.actor)); assert.ok(gm.text.includes(old.id));
    assert.match(gm.text, /not delivered/i); assert.match(gm.text, /not agreement/i);
    f.confirm();
    assert.equal(Object.values(f.get().messages).filter(x => x.to === old.actor && x.state === "pending").length, 0);
    assert.equal(f.get().cancellations[old.actor], "confirmed"); assert.equal(f.notice(old.actor).state, "cancelled");
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("persistent reviewers, GM and a bounded-retained worker keep legitimate current pending notices", () => {
  const f = setup(); try {
    const old = f.assign("Affected scope"); const retained = f.assign("Unaffected read-only scope");
    f.correct([old.id]);
    assert.equal(f.notice(old.actor).state, "cancelled");
    assert.equal(f.get().assignments[retained.id]!.revision, 2); assert.equal(f.get().assignments[retained.id]!.state, "running");
    for (const actor of ["gm", "nenya", "vilya", "narya", retained.actor]) {
      const m = f.notice(actor); assert.equal(m.state, "pending", actor); assert.equal(m.revision, 2); assert.equal(m.error, undefined); assert.equal(m.contentHash, envelopeContentHash(m));
    }
  } finally { f.store.close(); }
});

test("invalidated ownership descendants and their bound descendants receive only terminal audited notices", () => {
  const f = setup(); try {
    const owner = f.assign("Owned outcome", "owner", "gm", ["src"]);
    const child = f.assign("Delegated child", "worker", owner.actor, ["src/a.ts"]);
    f.store.change(f.id, "registered-descendant-fixture", w => { w!.actors["nested-observer"] = { id: "nested-observer", role: "worker", parent: child.actor, sessionID: "nested-observer" }; return w!; });
    f.correct([owner.id]);
    for (const t of [owner, child]) { assert.equal(f.get().assignments[t.id]!.state, "stale"); assert.equal(f.notice(t.actor).state, "cancelled"); }
    const descendant = f.notice("nested-observer"); assert.equal(descendant.state, "cancelled"); assert.ok(descendant.error!.includes(child.id), "permanent ancestor assignment is the recorded reason");
    assert.equal(f.notice("gm").state, "pending"); assert.ok(f.notice("gm").text.includes("nested-observer"));
  } finally { f.store.close(); }
});

test("an old SENDING envelope and its admission obligation stay unknown/blocking, not falsely retired by correction notice classification", () => {
  const f = setup(); try {
    const old = f.assign("Old scope");
    f.engine.message(f.id, "gm", "old-discussion", old.actor, "A meaningful older message may already be admitted");
    const m = Object.values(f.get().messages).at(-1)!;
    f.store.change(f.id, "native-delivery-in-flight", w => { w!.messages[m.id]!.state = "sending"; w!.background[`native-admission:${m.id}`] = { sessionID: old.actor, kind: "delivery-admission" }; return w!; });
    const obligation = f.get().background;
    f.correct();
    const sending = f.get().messages[m.id]!;
    assert.equal(sending.state, "sending"); assert.match(sending.error!, /requires native reconciliation/);
    assert.equal(sending.contentHash, m.contentHash); assert.equal(sending.text, m.text); assert.equal(sending.nativeID, m.nativeID);
    assert.deepEqual(f.get().background, obligation); assert.equal(f.get().cancellations[old.actor], "pending");
    assert.equal(f.notice(old.actor).state, "cancelled", "only the new, never-admitted correction notice is classified terminal");
    f.confirm();
    const integrated = f.proof("gm", "passing-current-integration", "current-integration");
    assert.throws(() => f.engine.accept(f.id, "gm", "cannot-bypass-admission", "current-integration", [integrated], "No false completion"), /Background work remains/);
    assert.equal(f.get().messages[m.id]!.state, "sending"); assert.deepEqual(f.get().background, obligation);
  } finally { f.store.close(); }
});

for (const fence of ["cancel-pending", "cancel-confirmed", "blocked", "uncertain-admission"] as const) test(`current retained correction/ordinary messages are not terminalized for a temporary ${fence} fence`, () => {
  const f = setup(); try {
    const old = f.assign("Affected scope"); const retained = f.assign("Retained current scope");
    f.store.change(f.id, `temporary:${fence}`, w => {
      if (fence === "cancel-pending") w!.cancellations[retained.actor] = "pending";
      if (fence === "cancel-confirmed") w!.cancellations[retained.actor] = "confirmed";
      if (fence === "blocked") w!.assignments[retained.id]!.state = "blocked";
      if (fence === "uncertain-admission") { const d = Object.values(w!.dispatches).find(d => d.actor === retained.actor)!; d.state = "uncertain"; w!.background[`native-admission:${d.id}`] = { sessionID: "gm", kind: "native-admission:old-turn" }; }
      return w!;
    });
    const background = f.get().background; f.correct([old.id]);
    assert.equal(f.get().assignments[retained.id]!.revision, 2); assert.notEqual(f.get().assignments[retained.id]!.state, "stale");
    assert.equal(f.notice(retained.actor).state, "pending"); assert.equal(f.notice(retained.actor).error, undefined); assert.deepEqual(f.get().background, background);
    f.engine.message(f.id, "gm", "new-current-discussion", retained.actor, "Meaningful current traffic awaiting supported continuation");
    const discussion = Object.values(f.get().messages).at(-1)!;
    assert.equal(discussion.kind, "discussion"); assert.equal(discussion.state, "pending"); assert.equal(discussion.error, undefined); assert.equal(discussion.revision, 2);
  } finally { f.store.close(); }
});

test("corrected alpha-only workflow closes after cancelling the stale worker, without an impossible pending correction delivery", () => {
  const f = setup(); try {
    const old = f.assign("Original both-files verification");
    f.correct(); f.confirm();
    assert.equal(f.get().cancellations[old.actor], "confirmed");
    f.engine.plan(f.id, "gm", "plan-2", "plan", "alpha-only-plan-v2", "Current verification is alpha-only; superseded activity is historical, not current evidence");
    for (const r of Object.values(f.get().reviews).filter(r => r.revision === 2)) f.engine.reviewResult(f.id, r.perspective, `plan-2:${r.id}`, r.id, "Current alpha-only plan supported");
    const current = f.assign("Current alpha-only verification"); const proof = f.proof(current.actor, "worker-alpha");
    f.engine.result(f.id, current.actor, "alpha-result", current.id, "Independent alpha sum is 20", [proof]);
    f.engine.acceptAssignment(f.id, "gm", "accept-alpha", current.id);
    const artifact = "alpha-only-current-v2"; const integrated = f.proof("gm", "fresh-integrated-alpha", artifact);
    f.engine.plan(f.id, "gm", "acceptance-2", "acceptance", artifact, "Current alpha content [4,7,9], expectedSum 20; superseded work is disclosed separately");
    for (const r of Object.values(f.get().reviews).filter(r => r.milestone === "acceptance")) f.engine.reviewResult(f.id, r.perspective, `acceptance-2:${r.id}`, r.id, "Fresh current evidence supported; no material concern");
    f.engine.accept(f.id, "gm", "close-corrected", artifact, [integrated], "Alpha independently sums to 20; old scope is not used as current evidence");
    assert.equal(f.get().state, "closed"); assert.equal(f.get().acceptedArtifact, artifact);
    assert.equal(f.get().assignments[current.id]!.state, "accepted"); assert.equal(f.get().assignments[old.id]!.state, "stale");
    assert.equal(Object.values(f.get().reviews).filter(r => r.revision === 2 && r.state === "answered").length, 6);
    assert.equal(f.notice(old.actor).state, "cancelled"); assert.match(f.notice(old.actor).error!, /superseded assignment/);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});
