import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Schema } from "effect";
import { Delegation, directInstructions, isSupportedOpenCodeVersion, validateDelegation } from "../src/plugin.js";
import { roleAgents } from "../src/contracts.js";

test("version check accepts OpenCode >=2.3.0 and rejects earlier or invalid versions", () => {
  for (const version of ["2.3.0", "2.3.1-rc.1", "2.4.0-beta.1", "2.4.1", "v2.4.1", "3.0.0", "3.1.0-rc.1"]) {
    assert.equal(isSupportedOpenCodeVersion(version), true, `Expected ${version} to be supported`);
  }
  for (const version of ["1.9.9", "2.0.0", "2.2.9", "2.3.0-rc.1", "0.9.0", "", "invalid", "2.4"]) {
    assert.equal(isSupportedOpenCodeVersion(version), false, `Expected ${version} to be rejected`);
  }
});

test("assignments need an objective, not a fixed file contract", () => {
  const decode = Schema.decodeUnknownSync(Delegation);
  const task = { task: "Fix invoice total", files: ["invoice.mjs"], checks: ["node --test invoice.test.mjs"] };
  validateDelegation(decode(task));
  validateDelegation(decode({ task: "Investigate and implement." }));
  for (const files of [[], ["../outside"], ["/absolute"], [".env"], ["a", "a"], Array(100).fill("file")]) {
    validateDelegation(decode({ ...task, files }));
  }
  for (const value of [{ task: " " }, { task: "" }, {}, { task: 42 }]) {
    assert.throws(() => validateDelegation(decode(value)));
  }
  validateDelegation(decode({ ...task, checks: [], references: ["invoice.mjs"] }));
});

test("profiles add no permission rules, model lock-in, step limit, or direct-work preference", async () => {
  const config = JSON.parse((await readFile("examples/opencode.jsonc", "utf8"))
    .split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n"));
  assert.equal(config.agents["ash-nazg"].hidden, false);
  assert.deepEqual(Object.keys(config.agents).filter((id) => id !== "ash-nazg").sort(), [...roleAgents].sort());
  for (const [id, profile] of Object.entries(config.agents) as Array<[string, { hidden?: boolean; mode: string }]>) {
    if (id === "ash-nazg") continue;
    assert.equal(profile.hidden, true, `${id} must be hidden from human selection`);
    assert.equal(profile.mode, "subagent");
  }
  assert.match(directInstructions, /Choose direct work or delegation/);
  assert.match(directInstructions, /revisable working notes/);
  assert.doesNotMatch(directInstructions, /by default|Do not use other delegation/);
  for (const profile of Object.values(config.agents) as Array<{ system?: string; permissions?: unknown; model?: string; steps?: number }>) {
    assert.equal(profile.system, undefined);
    assert.equal(profile.permissions, undefined);
    assert.equal(profile.model, undefined);
    assert.equal(profile.steps, undefined);
  }
});
