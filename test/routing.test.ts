import test from "node:test";
import assert from "node:assert/strict";
import { delegationRoles, enrichSubagentDescription, roleDescriptions } from "../src/plugin.js";

const profiles = Object.entries(roleDescriptions).map(([id, description]) => ({ id, mode: "subagent", description }));
const native = "Native instructions.\n\nAvailable subagents:\n- general: Native General.\n";

test("only coordinators receive their intended delegation roles", () => {
  assert.deepEqual(delegationRoles("ash-nazg"), ["rings-worker", "rings-owner", "rings-wizard"]);
  assert.deepEqual(delegationRoles("rings-owner"), ["rings-worker"]);
  for (const caller of ["build", "plan", "general", "rings-worker", "rings-vilya", "rings-wizard"]) {
    assert.deepEqual(delegationRoles(caller), []);
    assert.equal(enrichSubagentDescription(native, caller, profiles), native);
  }
});

test("catalog enrichment preserves native entries and is idempotent", () => {
  const result = enrichSubagentDescription(native, "ash-nazg", profiles);
  assert.match(result, /^Native instructions/);
  assert.match(result, /- general: Native General/);
  assert.equal(enrichSubagentDescription(result, "ash-nazg", profiles), result);
  assert.ok(result.indexOf("- rings-worker:") < result.indexOf("- general:"));
  const existing = enrichSubagentDescription(native + "- rings-worker: Existing.\n", "ash-nazg", profiles);
  assert.equal(existing.split("- rings-worker:").length - 1, 1);
});

test("missing headings, profiles, invalid modes, and customized descriptions are handled", () => {
  const result = enrichSubagentDescription("Native instructions.", "ash-nazg", [
    { id: "rings-worker", mode: "subagent", description: "Custom\n bounded work" },
    { id: "rings-owner", mode: "primary", description: "Not a child" },
  ]);
  assert.match(result, /Available subagents:\n/);
  assert.match(result, /- rings-worker: Custom bounded work/);
  assert.doesNotMatch(result, /- rings-(owner|wizard):/);
  assert.match(enrichSubagentDescription("", "rings-owner", [
    { id: "rings-worker", mode: "subagent", description: " " },
  ]), /Investigate, implement, and verify/);
  assert.equal(enrichSubagentDescription(native, "ash-nazg", []), native);
});

test("bounded role descriptions survive the Claude-agent 2048-character catalog-first policy", () => {
  const result = enrichSubagentDescription("Instructions ".repeat(400) + "\n\nAvailable subagents:\n" + "- native: Long.\n".repeat(200),
    "ash-nazg", profiles.map((profile) => ({ ...profile, description: "Custom description ".repeat(100) })));
  // Characterize the installed adapter's catalog-first shortening policy,
  // without changing or shortening the full native description in Rings.
  const index = result.indexOf("Available subagents:");
  const shortened = (result.slice(index) + "\n\n" + result.slice(0, index)).slice(0, 2048);
  for (const id of delegationRoles("ash-nazg")) assert.match(shortened, new RegExp(`- ${id}:`));
  assert.ok(result.endsWith("- native: Long.\n".repeat(200)));
});
