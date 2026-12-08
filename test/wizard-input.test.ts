import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";
import { instructions } from "../src/roles.js";

function setup() {
  const store = new Store(":memory:"); const engine = new Engine(store, () => 100, 10);
  const initial = engine.start("root", "/fixture", { source: "human", text: "Investigate the concrete disputed trace independently", interpretation: "Bounded trace investigation", constraints: "Read-only artifacts; no shell or external services", acceptance: "One independent Wizard report grounded in the trace" }, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const bind = (actor: string) => { const d = Object.values(get().dispatches).find(d => d.actor === actor && d.state === "pending")!; engine.bind(id, d.id, actor); engine.transitionDispatch(id, d.id, "started"); };
  bind("gm"); engine.plan(id, "gm", "plan", "plan", "trace-plan-v1", "Investigate trace evidence only after a direct response to a concrete concern");
  for (const perspective of ["nenya", "vilya", "narya"]) {
    bind(perspective); const r = Object.values(get().reviews).find(r => r.perspective === perspective)!;
    engine.reviewResult(id, perspective, `review:${perspective}`, r.id, perspective === "vilya" ? "No additional concern" : "A concrete unsupported claim", perspective === "vilya" ? undefined : { property: "correctness", claim: "Observed insertion does not establish external-notification atomicity", evidence: [], resolution: "Investigate trace.json independently", reopen: "New delivery evidence" });
  }
  const [concern, other] = Object.values(get().concerns);
  const input = { role: "wizard" as const, objective: "Investigate the unresolved claim against the trace", boundaries: "Read-only artifact investigation, no shell or external services", acceptance: "Report trace findings, limitations and evidence that would change the recommendation", dependencies: [], writes: [] };
  return { store, engine, id, get, bind, concern: concern!, other: other!, input };
}

function rejectUnchanged(f: ReturnType<typeof setup>, op: string, dispute: string | undefined, check: (error: Error) => void) {
  const before = f.get(); const events = f.store.events(f.id).length;
  assert.throws(() => f.engine.assign(f.id, "gm", op, { ...f.input, ...(dispute !== undefined ? { dispute } : {}) }), error => { assert.ok(error instanceof Error); check(error); return true; });
  assert.deepEqual(f.get(), before, "rejected assignment mutates no actors, assignments, dispatches, messages, or reviews");
  assert.equal(f.store.events(f.id).length, events, "rejection commits no event prefix");
}

test("missing Wizard dispute gives exact-ID hints and state before any assignment mutation", () => {
  const f = setup(); try {
    for (const dispute of [undefined, "", "   "]) rejectUnchanged(f, `missing:${dispute}`, dispute, error => {
      assert.match(error.message, /dispute is missing/); assert.match(error.message, /ONE exact concern.id from rings.status/);
      assert.ok(error.message.includes(`${f.concern.id} (unresolved)`)); assert.ok(error.message.includes(`${f.other.id} (unresolved)`));
      assert.doesNotMatch(error.message, /no direct response attempt/);
    });
  } finally { f.store.close(); }
});

test("prose, embedded/list/padded IDs and unknown keys never alias an exact Wizard concern ID", () => {
  const f = setup(); try {
    f.engine.respond(f.id, "gm", "real-direct-response", f.concern.id, "My substantive alternative interpretation of the trace", false);
    const malformed = ["Investigate the conflicting claims about insertion and delivery", `Formal concern ${f.concern.id} after the advocate's response`, `Unresolved formal concern ${f.concern.id}. Direct response is recorded; investigate independently.`, `${f.concern.id}, ${f.other.id}`, JSON.stringify({ id: f.concern.id }), ` ${f.concern.id}`, `${f.concern.id} `, "concern-does-not-exist", "toString", "__proto__"];
    for (const [index, dispute] of malformed.entries()) rejectUnchanged(f, `malformed:${index}`, dispute, error => {
      assert.match(error.message, /Unknown Wizard dispute concern ID/); assert.match(error.message, /not an exact concern key/);
      assert.match(error.message, /not claim\/question text, descriptive prose, or a list of IDs/);
      assert.ok(error.message.includes(`${f.concern.id} (unresolved)`));
      assert.doesNotMatch(error.message, /no direct response attempt/);
    });
  } finally { f.store.close(); }
});

test("an exact unresolved concern without a direct response has a distinct actionable error", () => {
  const f = setup(); try {
    rejectUnchanged(f, "no-direct-response", f.concern.id, error => {
      assert.ok(error.message.includes(`Wizard concern ${f.concern.id} is unresolved but has no direct response attempt from another participant`));
      assert.ok(error.message.includes(`concern:"${f.concern.id}"`)); assert.match(error.message, /rings.concern_response/);
      assert.match(error.message, /ordinary rings.message.*self-response does not satisfy this guard/);
      assert.doesNotMatch(error.message, /Unknown Wizard|dispute is missing/);
    });
    f.engine.respond(f.id, f.concern.author, "author-self-response", f.concern.id, "I repeat my concern", false);
    rejectUnchanged(f, "self-only", f.concern.id, error => assert.match(error.message, /no direct response attempt from another participant/));
  } finally { f.store.close(); }
});

for (const disposition of ["evidence", "change", "tradeoff", "superseded"] as const) test(`an exact ${disposition} concern reports its disposition instead of misdiagnosing the response guard`, () => {
  const f = setup(); try {
    f.engine.dispose(f.id, "gm", "disposed", f.concern.id, disposition, "Reasoned disposition of the protected claim");
    rejectUnchanged(f, "resolved", f.concern.id, error => {
      assert.ok(error.message.includes(`Wizard concern ${f.concern.id} is ${disposition}, not unresolved`));
      assert.match(error.message, /exact current proposal version 1/); assert.match(error.message, /author or Game Master may explicitly reopen/);
      assert.doesNotMatch(error.message, /no direct response attempt|Unknown Wizard/);
    });
    assert.equal(f.get().concerns[f.concern.id]!.dispositionVersion, 1); assert.equal(f.get().concerns[f.concern.id]!.acknowledged, false);
  } finally { f.store.close(); }
});

test("ordinary advocate message alone is not a response record, but an exact typed substantive reply permits one fresh Wizard", () => {
  const f = setup(); try {
    f.engine.message(f.id, "root", "advocate-message", "gm", "My view is that insertion evidence does not establish notification atomicity");
    rejectUnchanged(f, "message-is-not-response", f.concern.id, error => assert.match(error.message, /no direct response attempt/));
    const beforeActors = f.get().actors; const gm = beforeActors.gm!;
    f.engine.respond(f.id, "root", "advocate-typed-response", f.concern.id, "I retract the universal delivery claim; independently examine what the trace establishes", false);
    const notifications = Object.values(f.get().messages).filter(m => m.kind === "concern-response" && m.to === "gm");
    assert.equal(notifications.length, 1, "the substantive typed response already notifies GM exactly once");
    assert.equal(notifications[0]!.from, "ash");
    assert.equal(f.get().concerns[f.concern.id]!.responses.length, 1, "notification is not a second advocate response");
    f.engine.assign(f.id, "gm", "one-fresh-wizard", { ...f.input, dispute: f.concern.id });
    const w = f.get(); const assignments = Object.values(w.assignments); assert.equal(assignments.length, 1);
    const task = assignments[0]!; const wizard = w.actors[task.actor]!;
    assert.equal(task.dispute, f.concern.id); assert.equal(task.owner, "gm"); assert.equal(task.state, "pending");
    assert.equal(wizard.role, "wizard"); assert.equal(wizard.parent, "gm"); assert.equal(wizard.sessionID, undefined);
    assert.equal(beforeActors[wizard.id], undefined, "independent investigation gets a fresh actor identity"); assert.notEqual(wizard.id, f.concern.author); assert.notEqual(wizard.id, gm.id);
    const dispatches = Object.values(w.dispatches).filter(d => d.actor === wizard.id); assert.equal(dispatches.length, 1);
    assert.equal(dispatches[0]!.state, "pending"); assert.equal(dispatches[0]!.parent, "gm"); assert.equal(dispatches[0]!.sessionID, undefined);
    assert.ok(dispatches[0]!.text.includes(JSON.stringify(w.concerns[f.concern.id]))); assert.match(dispatches[0]!.text, /Investigate independently/);
    assert.equal(w.concerns[f.concern.id]!.disposition, "unresolved");
    rejectUnchanged(f, "duplicate-pending-wizard", f.concern.id, error => assert.match(error.message, /already has an active Wizard/));
    f.bind(wizard.id);
    rejectUnchanged(f, "duplicate-running-wizard", f.concern.id, error => assert.match(error.message, /already has an active Wizard/));
    assert.equal(Object.values(f.get().actors).filter(a => a.role === "wizard").length, 1);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("a real GM non-author response satisfies the existing guard without requiring a manufactured Ash reply", () => {
  const f = setup(); try {
    f.engine.respond(f.id, "gm", "gm-substantive-response", f.concern.id, "Here is my own substantive counterargument to the concern", false);
    assert.ok(f.get().concerns[f.concern.id]!.responses.some(r => r.actor === "gm"));
    assert.ok(!f.get().concerns[f.concern.id]!.responses.some(r => r.actor === "ash"));
    f.engine.assign(f.id, "gm", "eligible-exact-id", { ...f.input, dispute: f.concern.id });
    assert.equal(Object.values(f.get().actors).filter(a => a.role === "wizard").length, 1);
  } finally { f.store.close(); }
});

test("GM and Ash prompts distinguish exact concern keys, real advocacy and typed response linkage", () => {
  const gm = instructions["rings-game-master"]!; const ash = instructions["ash-nazg"]!;
  assert.match(gm, /dispute must be ONE exact concern.id shown in the concern record or rings.status/);
  assert.match(gm, /never a descriptive question, claim, embedded-ID sentence, or list of IDs/);
  assert.match(gm, /investigative prose belongs in objective\/boundaries/);
  assert.match(gm, /actual advocate.*rings.concern_response using that exact concern ID/);
  assert.match(gm, /general rings.message alone is not that record/);
  assert.match(gm, /Do not create a worker to impersonate a claimant/);
  assert.match(ash, /record your own substantive view with rings.concern_response/);
  assert.match(ash, /concern:exactConcernID, text:yourResponse, reopen:false/);
  assert.match(ash, /rings.message alone is not a concern response/);
  assert.match(ash, /Do not impersonate another advocate or invent their answer/);
  for (const instruction of Object.values(instructions)) {
    assert.match(instruction, /artifact read-only from a runtime turn fence/, "accepted correction prompt fix is preserved");
    assert.ok(instruction.includes("Explicit human restrictions on tools still apply; this distinction never authorizes a forbidden tool."), "artifact read-only clarification cannot override a human tool prohibition");
    assert.match(instruction, /native runtime explicitly marks this turn read-only or stopped.*rings_control.*never invoke execute/, "an actual runtime fence still forbids execute");
  }
});
