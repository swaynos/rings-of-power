import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.js";
import { Engine, stable } from "./procedural-engine.js";
import { invariant, perspectives } from "../src/schema.js";
function setup(window = 10) {
  let clock = 100; const store = new Store(":memory:"); const engine = new Engine(store, () => clock, window);
  const w = engine.start("root", "/fixture", { source: "human-1", text: "Deliver a correct bounded result", interpretation: "Fix the issue", constraints: "No commit", acceptance: "Behavior holds" }, "start");
  engine.bind(w.id, Object.keys(w.dispatches)[0]!, "gm-session");
  engine.transitionDispatch(w.id, Object.keys(w.dispatches)[0]!, "started");
  engine.plan(w.id, "gm-session", "plan", "plan", "plan-v1", "Inspect the proposed design");
  for (const d of Object.values(store.get(w.id)!.dispatches).filter(d => d.actor !== "gm")) { engine.bind(w.id, d.id, `${d.actor}-session`); engine.transitionDispatch(w.id, d.id, "started"); if (d.reference) engine.markNotified(w.id, `notified:${d.id}`, d.reference); }
  return { store, engine, id: w.id, get: () => store.get(w.id)!, tick: () => { clock += 20; } };
}
const assignment = { role: "worker" as const, objective: "Fix the formula", boundaries: "Only formula source", acceptance: "Regression passes", dependencies: [], writes: ["src/formula.ts"] };

test("one identity and operation deduplication survive event replay", () => {
  const f = setup(); const before = f.get();
  f.engine.plan(f.id, "gm-session", "plan", "plan", "plan-v1", "duplicate");
  assert.deepEqual(f.get(), before); assert.deepEqual(f.store.replay(f.id), before);
  assert.equal(Object.values(before.actors).filter(a => a.role === "ash-nazg").length, 1);
  assert.equal(Object.keys(before.reviews).length, 3); f.store.close();
});
test("Ash-nazg cannot select reviewers, create assignments, or dispose concerns", () => {
  const f = setup();
  assert.throws(() => f.engine.plan(f.id, "root", "bad-plan", "plan", "x", "x"), /cannot perform/);
  assert.throws(() => f.engine.assign(f.id, "root", "bad-assign", assignment), /cannot perform/);
  assert.throws(() => f.engine.dispose(f.id, "root", "bad-dispose", "x", "tradeoff", "x"), /cannot perform/);
  assert.throws(() => f.engine.message(f.id, "root", "gate", "nenya", "Select this review"), /Game Master/); f.store.close();
});
test("all Three get plan, material change, and acceptance opportunities with stable identities", () => {
  const f = setup();
  f.engine.plan(f.id, "gm-session", "change", "change", "plan-v2", "Changed boundary");
  f.engine.plan(f.id, "gm-session", "integrated", "acceptance", "artifact-hash", "Inspect integrated result");
  const w = f.get(); assert.equal(Object.keys(w.reviews).length, 9);
  for (const p of perspectives) { assert.equal(w.actors[p]!.sessionID, `${p}-session`); assert.equal(Object.values(w.reviews).filter(r => r.perspective === p).length, 3); }
  assert.equal(Object.keys(w.actors).length, 5); f.store.close();
});
test("duplicate assignments do not create duplicate actors or dispatches", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "task", assignment);
  const before = f.get(); f.engine.assign(f.id, "gm-session", "task", assignment);
  assert.deepEqual(f.get(), before); f.store.close();
});
test("write boundaries prevent parallel conflicts and parent traversal", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "one", assignment);
  assert.throws(() => f.engine.assign(f.id, "gm-session", "two", { ...assignment, writes: ["src"] }), /conflicts/);
  assert.throws(() => f.engine.assign(f.id, "gm-session", "three", { ...assignment, writes: ["../outside"] }), /traversal/); f.store.close();
});
test("missing participation is explicit and never becomes agreement", () => {
  const f = setup(); f.tick(); f.engine.expire(f.id);
  assert.ok(Object.values(f.get().reviews).every(r => r.state === "missing" && !r.response));
  assert.equal(Object.values(f.get().messages).filter(m => m.kind === "missing-review").length, 3); f.store.close();
});
test("review responses require the correct persistent author and current revision", () => {
  const f = setup(); const r = Object.values(f.get().reviews).find(r => r.perspective === "nenya")!;
  assert.throws(() => f.engine.reviewResult(f.id, "vilya-session", "wrong", r.id, "Fine"), /does not belong/);
  f.engine.correct(f.id, "correction", "human-2", "Use a different approach");
  assert.throws(() => f.engine.reviewResult(f.id, "nenya-session", "stale", r.id, "Fine"), /revision/); f.store.close();
});
test("concerns survive dispositions and can be reopened by their author", () => {
  const f = setup(); const r = Object.values(f.get().reviews)[0]!;
  f.engine.reviewResult(f.id, `${r.perspective}-session`, "review", r.id, "Complexity concern", { property: "simplicity", claim: "Extra service is unnecessary", evidence: [], resolution: "Use the existing module", reopen: "The extra service remains" });
  const c = Object.values(f.get().concerns)[0]!;
  f.engine.respond(f.id, "root", "attempt", c.id, "The service provides isolation", false);
  f.engine.dispose(f.id, "gm-session", "tradeoff", c.id, "tradeoff", "Isolation is worth the complexity within the objective");
  assert.equal(f.get().concerns[c.id]!.acknowledged, false);
  assert.equal(Object.values(f.get().messages).filter(m => m.kind === "disposition").length, 1);
  f.engine.respond(f.id, `${r.perspective}-session`, "reopen", c.id, "Isolation is not demonstrated", true, f.get().concerns[c.id]!.dispositionVersion);
  assert.equal(f.get().concerns[c.id]!.disposition, "unresolved"); f.store.close();
});
test("Wizard requires a real unresolved concern and a direct response attempt", () => {
  const f = setup(); const wizard = { ...assignment, role: "wizard" as const, writes: [] };
  assert.throws(() => f.engine.assign(f.id, "gm-session", "quota", wizard), /unresolved concern/);
  const r = Object.values(f.get().reviews)[0]!;
  f.engine.reviewResult(f.id, `${r.perspective}-session`, "review", r.id, "A disputed premise", { property: "correctness", claim: "Retry duplicates delivery", evidence: [], resolution: "Run failure experiment", reopen: "Evidence changes" });
  const c = Object.values(f.get().concerns)[0]!;
  assert.throws(() => f.engine.assign(f.id, "gm-session", "early", { ...wizard, dispute: c.id }), /direct response/);
  f.engine.respond(f.id, "root", "response", c.id, "The handler is believed to be idempotent", false);
  f.engine.assign(f.id, "gm-session", "wizard", { ...wizard, dispute: c.id });
  assert.equal(Object.values(f.get().actors).filter(a => a.role === "wizard").length, 1); f.store.close();
});
test("Stop fences dispatch, preserves late reports, and cannot be cleared by an internal message", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "task", assignment);
  const t = Object.values(f.get().assignments)[0]!;
  const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!; f.engine.bind(f.id, d.id, "worker-session");
  f.engine.stop(f.id, "stop");
  assert.throws(() => f.engine.message(f.id, "worker-session", "late-message", "gm", "Resume"), /stopped/);
  assert.throws(() => f.engine.assign(f.id, "gm-session", "late-task", { ...assignment, writes: [] }), /stopped/);
  f.engine.result(f.id, "worker-session", "late-result", t.id, "Late evidence is still useful", []);
  assert.equal(f.get().state, "stopped"); assert.equal(f.get().assignments[t.id]!.state, "stale");
  assert.throws(() => f.engine.bind(f.id, d.id, "another-session"), /cancelled/); f.store.close();
});
test("a human correction invalidates old acceptance evidence and affected assignments", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "task", assignment);
  f.engine.evidence(f.id, "gm-session", "evidence", { artifact: "src", identity: "hash-v1", method: "node --test", result: "pass", behavior: "Regression", limits: "" });
  f.engine.correct(f.id, "human-change", "human-2", "New acceptance behavior");
  assert.equal(f.get().objectives.length, 2); assert.ok(Object.values(f.get().reviews).every(r => r.state === "stale"));
  assert.ok(Object.values(f.get().assignments).every(a => a.state === "stale"));
  assert.throws(() => f.engine.accept(f.id, "gm-session", "old-acceptance", "hash-v1", Object.keys(f.get().evidence), "Done"), /current revision/); f.store.close();
});
test("acceptance requires current integrated evidence and all review opportunities, not unanimous endorsement", () => {
  const f = setup();
  f.engine.evidence(f.id, "gm-session", "evidence", { artifact: "result", identity: "sha256:current", method: "behavior test", result: "pass", behavior: "Required result", limits: "One environment" });
  const ids = Object.keys(f.get().evidence);
  assert.throws(() => f.engine.accept(f.id, "gm-session", "no-reviews", "sha256:current", ids, "Done"), /review opportunity/);
  f.engine.plan(f.id, "gm-session", "acceptance", "acceptance", "sha256:current", "Inspect the integrated result");
  f.tick(); f.engine.expire(f.id);
  f.engine.accept(f.id, "gm-session", "done", "sha256:current", ids, "Verified result with missing-review limitations");
  assert.equal(f.get().state, "closed");
  const notice = Object.values(f.get().messages).find(m => m.kind === "acceptance")!;
  assert.match(notice.text, /missingReviews/); f.store.close();
});
test("storage failure rolls back event, projection, and outbound message as one transaction", () => {
  let fail = false; const store = new Store(":memory:", point => { if (fail && point === "before-commit") throw new Error("power failure"); });
  const engine = new Engine(store); const w = engine.start("root", "/fixture", { source: "human", text: "Goal", interpretation: "Goal", constraints: "", acceptance: "Pass" }, "start");
  fail = true; assert.throws(() => engine.message(w.id, "root", "message", "gm", "Proposal"), /power failure/);
  assert.deepEqual(store.get(w.id), w); assert.equal(store.events(w.id).length, 1); store.close();
});
test("independent store handles serialize state and fence scheduler ownership", () => {
  const path = join(mkdtempSync(join(tmpdir(), "rings-store-")), "state.sqlite"); const a = new Store(path); const b = new Store(path);
  const e = new Engine(a); const w = e.start("root", "/fixture", { source: "human", text: "Goal", interpretation: "Goal", constraints: "", acceptance: "Pass" }, "start");
  assert.equal(a.acquire(w.id, "a", 100, 20), true); assert.equal(b.acquire(w.id, "b", 105, 20), false); assert.equal(b.acquire(w.id, "b", 121, 20), true);
  new Engine(b).message(w.id, "root", "message", "gm", "Proposal"); assert.equal(a.get(w.id)!.sequence, 2); a.close(); b.close();
});
test("unsupported schema is rejected without a compatibility adapter", () => {
  const store = new Store(":memory:"); store.db.prepare("UPDATE contract SET version=99").run();
  // Per-workflow decoding also rejects unsupported state.
  store.db.prepare("INSERT INTO workflows VALUES (?,?)").run("old", JSON.stringify({ schema: 99 }));
  assert.throws(() => store.get("old"), /Unsupported Rings schema/); store.close();
});
test("generated event sequences preserve identity, Stop, and revision invariants", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const f = setup(); let n = seed;
    for (let i = 0; i < 50; i++) {
      n = (n * 1664525 + 1013904223) >>> 0;
      try {
        switch (n % 5) {
          case 0: f.engine.message(f.id, "root", `${seed}:${i}`, "gm", "A proposal"); break;
          case 1: f.engine.correct(f.id, `${seed}:${i}`, `human-${i}`, "An updated objective"); break;
          case 2: f.engine.stop(f.id, `${seed}:${i}`); break;
          case 3: f.tick(); f.engine.expire(f.id); break;
          case 4: f.engine.assign(f.id, "gm-session", `${seed}:${i}`, { ...assignment, writes: [`src/${i}.ts`] }); break;
        }
      } catch { /* Rejected transitions are expected. The committed state must remain valid. */ }
      invariant(f.get()); assert.equal(f.get().actors.ash!.sessionID, "root");
    }
    assert.deepEqual(f.store.replay(f.id), f.get()); f.store.close();
  }
});
test("IDs are deterministic but distinct across workflows and operations", () => { assert.equal(stable("a", "b"), stable("a", "b")); assert.notEqual(stable("a", "bc"), stable("ab", "c")); });

test("human classification commits correction and invalidation in the same event", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "task", assignment);
  f.engine.humanInput(f.id, "human-2", "Change the required behavior");
  assert.throws(() => f.engine.assign(f.id, "gm-session", "held", { ...assignment, writes: [] }), /classification/);
  const count = f.store.events(f.id).length;
  f.engine.classifyHuman(f.id, "root", "classification", "human-2", "correction", ["*"]);
  assert.equal(f.store.events(f.id).length, count + 1);
  assert.equal(f.get().objectives.at(-1)!.text, "Change the required behavior");
  assert.equal(f.get().objectives.at(-1)!.source, "human-2");
  assert.ok(Object.values(f.get().assignments).every(t => t.state === "stale"));
  f.store.close();
});
test("bounded correction retains unrelated assignments but not old acceptance", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "one", assignment);
  f.engine.assign(f.id, "gm-session", "two", { ...assignment, writes: ["other.ts"] });
  const tasks = Object.values(f.get().assignments);
  f.engine.humanInput(f.id, "source", "Change the first outcome only");
  f.engine.classifyHuman(f.id, "root", "classify", "source", "correction", [tasks[0]!.id]);
  assert.equal(f.get().assignments[tasks[0]!.id]!.state, "stale");
  assert.equal(f.get().assignments[tasks[1]!.id]!.state, "pending");
  assert.equal(f.get().assignments[tasks[1]!.id]!.revision, 2);
  const retained = Object.values(f.get().dispatches).find(d => d.actor === tasks[1]!.actor)!;
  assert.equal(retained.state, "pending"); assert.equal(retained.revision, 2);
  f.store.close();
});
test("background work prevents acceptance even if evidence and reviews would pass", () => {
  const f = setup();
  f.engine.plan(f.id, "gm-session", "integrated", "acceptance", "result-v1", "Inspect"); f.tick(); f.engine.expire(f.id);
  f.engine.evidence(f.id, "gm-session", "check", { artifact: "result", identity: "result-v1", method: "check", result: "pass", behavior: "Contract", limits: "" });
  f.store.change(f.id, "background-start", w => { w!.background.shell = { sessionID: "worker", kind: "shell" }; return w!; });
  assert.throws(() => f.engine.accept(f.id, "gm-session", "premature", "result-v1", Object.keys(f.get().evidence), "Done"), /Background work/);
  f.store.close();
});
test("normalized declarations cannot evade conflict detection", () => {
  const f = setup(); f.engine.assign(f.id, "gm-session", "one", assignment);
  assert.throws(() => f.engine.assign(f.id, "gm-session", "two", { ...assignment, writes: ["./src/formula.ts"] }), /conflicts/);
  assert.throws(() => f.engine.assign(f.id, "gm-session", "glob", { ...assignment, writes: ["src/**"] }), /relative paths/);
  f.store.close();
});

test("a concern author receives a real response opportunity without acquiring a veto", () => {
  const f = setup(); const r = Object.values(f.get().reviews)[0]!;
  f.engine.reviewResult(f.id, `${r.perspective}-session`, "review", r.id, "A bounded tradeoff", { property: "simplicity", claim: "The adapter adds complexity", evidence: [], resolution: "Explain the necessary compatibility boundary", reopen: "The boundary is unnecessary" });
  const c = Object.values(f.get().concerns)[0]!;
  f.engine.plan(f.id, "gm-session", "final-review", "acceptance", "result-v1", "Inspect the final result");
  f.tick(); f.engine.expire(f.id);
  f.engine.evidence(f.id, "gm-session", "check", { artifact: "result", identity: "result-v1", method: "inspect", result: "pass", behavior: "Required compatibility holds", limits: "One boundary" });
  f.engine.dispose(f.id, "gm-session", "disposition", c.id, "tradeoff", "The compatibility boundary needs this small adapter");
  assert.throws(() => f.engine.accept(f.id, "gm-session", "too-early", "result-v1", Object.keys(f.get().evidence), "Verified"), /open response opportunity/);
  f.engine.markNotified(f.id, "disposition-admitted", `proposal:${c.id}:${f.get().concerns[c.id]!.dispositionVersion}`);
  f.tick(); f.engine.expire(f.id);
  f.engine.accept(f.id, "gm-session", "bounded-acceptance", "result-v1", Object.keys(f.get().evidence), "Verified with the unacknowledged tradeoff reported");
  assert.equal(f.get().state, "closed");
  assert.ok(Object.values(f.get().messages).find(m => m.kind === "acceptance")!.text.includes(c.id));
  f.store.close();
});


test("an expired concern response window wakes coordination once and does not imply agreement", () => {
  const f = setup(); const r = Object.values(f.get().reviews)[0]!;
  f.engine.reviewResult(f.id, `${r.perspective}-session`, "review", r.id, "A tradeoff", { property: "simplicity", claim: "One adapter", evidence: [], resolution: "Explain", reopen: "Unneeded" });
  const c = Object.values(f.get().concerns)[0]!;
  f.engine.dispose(f.id, "gm-session", "dispose", c.id, "tradeoff", "Required boundary");
  f.tick(); f.engine.expire(f.id); f.tick(); f.engine.expire(f.id);
  assert.equal(Object.values(f.get().messages).filter(m => m.kind === "concern-window-ended").length, 1);
  assert.equal(f.get().concerns[c.id]!.acknowledged, false);
  assert.equal(f.get().concerns[c.id]!.responseDue, undefined);
  f.store.close();
});

test("a worker can respond directly without taking disposition or reopening authority", () => {
  const f = setup(); const r = Object.values(f.get().reviews)[0]!;
  f.engine.reviewResult(f.id, `${r.perspective}-session`, "review", r.id, "Check this claim", { property: "correctness", claim: "Worker claim", evidence: [], resolution: "Direct response", reopen: "New evidence" });
  const c = Object.values(f.get().concerns)[0]!;
  f.engine.assign(f.id, "gm-session", "assign", { role: "worker", objective: "Investigate", boundaries: "Read only", acceptance: "Evidence", dependencies: [], writes: [] });
  const d = Object.values(f.get().dispatches).find(d => f.get().actors[d.actor]?.role === "worker")!;
  f.engine.bind(f.id, d.id, "worker-session");
  f.engine.respond(f.id, "worker-session", "response", c.id, "Here is the direct response", false);
  assert.equal(f.get().concerns[c.id]!.responses[0]!.actor, d.actor);
  assert.equal(f.get().concerns[c.id]!.acknowledged, false);
  assert.throws(() => f.engine.respond(f.id, "worker-session", "reopen", c.id, "Reopen", true), /Only the author or Game Master/);
  f.store.close();
});


test("baseline failure selection produces an actionable error without weakening acceptance", () => {
  const f = setup();
  f.engine.evidence(f.id, "gm-session", "baseline", { artifact: "invoice.mjs", identity: "broken-v1", method: "node --test", result: "fail", behavior: "The old formula fails", limits: "Baseline" });
  f.engine.goalRecovery(f.id, "gm-session", "bounded-fixture-repair", { action: "begin", requirement: "objective", classification: "defect", hypothesis: "Wrong formula", change: "Correct formula", expected: "Four regression cases pass" });
  f.engine.evidence(f.id, "gm-session", "repaired", { artifact: "invoice.mjs", identity: "fixed-v1", method: "node --test", result: "pass", behavior: "The repaired formula passes", limits: "Four cases" });
  const ids = Object.keys(f.get().evidence);
  assert.throws(() => f.engine.accept(f.id, "gm-session", "bad-selection", "fixed-v1", ids, "Test"), /Invalid selected evidence:.*fail.*Preserve baseline failures/);
  assert.equal(f.get().state, "active");
  assert.equal(Object.keys(f.get().evidence).length, 2);
  f.store.close();
});
