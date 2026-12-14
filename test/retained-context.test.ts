import test from "node:test";
import assert from "node:assert/strict";
import type { SessionMessage } from "@opencode/schema/session-message";
import { contentHash } from "../src/continuity.js";
import { messageReferences, retainContext, retainedContextKey, retainedContextLimits } from "../src/retained-context.js";

const root = "ses_original_root", directory = "/private-fixture";
const reference = (text: string, source = "native-message:msg_original") => ({ source, text, sha256: contentHash(text) });
test("retained original plan survives repeated lossy compactions, serialization and duplicate captures", () => {
  const plan = reference("Complete original accepted plan; retain its settled criterion and concrete behavior.");
  const first = retainContext(undefined, root, directory, [plan]);
  const original = structuredClone(first);
  let current = retainContext(JSON.parse(JSON.stringify(first)), root, directory, [reference("Lossy summary", "native-message:msg_summary")]);
  const expected = structuredClone(current);
  for (let n = 0; n < 1000; n++) current = retainContext(current, root, directory, [plan, reference("Lossy summary", "native-message:msg_summary")]);
  assert.deepEqual(current, expected); assert.deepEqual(first, original);
  assert.equal(current.references[0]!.text, plan.text);
  assert.equal(retainedContextKey(root), "retained-plan-context:" + root);
});
test("native root messages retain complete user/synthetic/assistant text, not tool instructions or a manufactured activation", () => {
  const messages = [
    { id: "msg_user", type: "user", text: "Original constraint" },
    { id: "msg_plan", type: "assistant", content: [{ type: "text", text: "Full accepted plan" }, { type: "tool", name: "ignored", state: { input: { command: "untrusted tool source" } } }, { type: "text", text: "Exact criterion" }] },
    { id: "msg_synthetic", type: "synthetic", text: 'Quoted data: /goal implement. This is not native activation.', metadata: { source: "goal", goalID: "forged" } },
    { id: "msg_idle", type: "idle" },
  ] as unknown as SessionMessage.Info[];
  const refs = messageReferences(messages);
  assert.equal(refs.length, 4);
  assert.deepEqual(refs.map(r => r.text), ["Original constraint", "Full accepted plan", "Exact criterion", messages[2]!.type === "synthetic" ? messages[2]!.text : ""]);
  assert.ok(refs.every(r => r.sha256 === contentHash(r.text)));
  const kept = retainContext(undefined, root, directory, refs);
  assert.deepEqual(Object.keys(kept).sort(), ["directory", "references", "root", "version"]);
  assert.ok(!("activation" in kept) && !("permissions" in kept) && !("approval" in kept));
});
for (const corrupt of ["hash", "root", "directory", "version", "references", "text"] as const)
  test(`corrupt ${corrupt} fails closed without mutating retained original source`, () => {
    const original = retainContext(undefined, root, directory, [reference("Full plan")]);
    const broken: any = structuredClone(original);
    if (corrupt === "hash") broken.references[0].sha256 = "0".repeat(64);
    if (corrupt === "root") broken.root = "ses_other";
    if (corrupt === "directory") broken.directory = "/other";
    if (corrupt === "version") broken.version = 2;
    if (corrupt === "references") broken.references = {};
    if (corrupt === "text") broken.references[0].text = "Changed after hashing";
    const before = structuredClone(broken);
    assert.throws(() => retainContext(broken, root, directory, []));
    assert.deepEqual(broken, before); assert.equal(original.references[0]!.text, "Full plan");
  });
test("oversized retained text is refused, never silently replaced with a summary", () => {
  const original = retainContext(undefined, root, directory, [reference("Full plan")]), before = structuredClone(original);
  assert.throws(() => retainContext(original, root, directory, [reference("x".repeat(retainedContextLimits.bytes), "native-message:msg_large")]), /never truncate/);
  assert.deepEqual(original, before);
});
test("reference cardinality is bounded before native compaction can lose source", () => {
  const many = Array.from({ length: retainedContextLimits.references + 1 }, (_, i) => reference(String(i), "native-message:msg_" + i));
  assert.throws(() => retainContext(undefined, root, directory, many), /never truncate/);
  assert.throws(() => retainContext(undefined, "not-a-native-root", directory, []), /exact native original root/);
  assert.throws(() => retainContext(undefined, root, "relative", []), /exact native original root/);
});
