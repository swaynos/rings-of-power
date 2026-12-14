import test from "node:test";
import assert from "node:assert/strict";
import { boundedStatus } from "../src/status.js";

test("large status is explicitly incomplete, bounded and losslessly readable without filesystem access", () => {
  const evidence = { id: "evidence-large", sequence: 99, result: "fail", identity: "exact-r1", behavior: "🧭 observed\n".repeat(20000) + "EXACT-END", limits: "Preserved failure, not delivery" };
  const state = { workflow: "workflow-private", state: "closed", revision: 1, evidence: { [evidence.id]: evidence }, goalStatus: { kind: "delivery", outcome: "open", candidate: "exact-r1", requirements: [{ id: "objective", version: 1, required: true, purpose: "behavior", state: "failed", evidence: [evidence.id] }, { id: "optional", required: false, state: "satisfied" }] } };
  const before = JSON.stringify(state), summary = boundedStatus(state) as any;
  assert.equal(summary.view, "bounded-status-summary"); assert.equal(summary.incomplete, true);
  assert.equal(summary.goalStatus.requiredOutcomeStates.failed, 1); assert.equal(summary.goalStatus.requiredOutcomeStates.satisfied, undefined);
  assert.ok(JSON.stringify(summary).length < 8000); assert.match(summary.limits, /not artifact verification/);
  let text = "", offset = 0, expectedSHA256: string | undefined;
  for (;;) {
    const page = boundedStatus(state, { section: "evidence", id: evidence.id, offset, limit: 2001, expectedSHA256 }) as any;
    assert.ok(page.text.length <= 2001); assert.ok(JSON.stringify(page).length < 6000);
    expectedSHA256 ??= page.sha256; assert.equal(page.sha256, expectedSHA256);
    text += page.text; if (page.nextOffset === null) break; assert.ok(page.nextOffset > offset); offset = page.nextOffset;
  }
  assert.throws(() => boundedStatus(state, { section: "evidence", id: evidence.id, offset: 2001, expectedSHA256: "changed-record" }), /record changed/);
  assert.deepEqual(JSON.parse(text), evidence); assert.equal(JSON.stringify(state), before);
  for (const input of [{ section: "__proto__" }, { section: "evidence", id: "__proto__" }, { section: "evidence", offset: -1 }, { section: "evidence", limit: 4097 }, { offset: 0 }])
    assert.throws(() => boundedStatus(state, input));
  assert.deepEqual(boundedStatus({ workflow: "small", state: "stopped" }), { workflow: "small", state: "stopped" });
});
