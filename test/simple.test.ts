import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Schema } from "effect";
import { Delegation, directInstructions, isSupportedOpenCodeVersion, validateDelegation } from "../src/plugin.js";

test("version check accepts OpenCode >=2.3.0 and rejects earlier or invalid versions", () => {
  for (const version of ["2.3.0", "2.3.1-rc.1", "2.4.0-beta.1", "2.4.1", "v2.4.1", "3.0.0", "3.1.0-rc.1"]) {
    assert.equal(isSupportedOpenCodeVersion(version), true, `Expected ${version} to be supported`);
  }
  for (const version of ["1.9.9", "2.0.0", "2.2.9", "2.3.0-rc.1", "0.9.0", "", "invalid", "2.4"]) {
    assert.equal(isSupportedOpenCodeVersion(version), false, `Expected ${version} to be rejected`);
  }
});

test("simple delegation rejects invalid input before execution", () => {
  const decode = Schema.decodeUnknownSync(Delegation);
  const task = { task: "Fix invoice total", files: ["invoice.mjs"], checks: ["node --test invoice.test.mjs"] };
  validateDelegation(decode(task));
  for (const files of [[], ["../outside"], ["/absolute"], [".env"], ["a", "a"]]) {
    assert.throws(() => validateDelegation(decode({ ...task, files })));
  }
  for (const value of [
    { ...task, checks: [] },
    { ...task, task: " " },
    { ...task, checks: [" "] },
    { ...task, references: ["invoice.mjs"] },
  ]) {
    assert.throws(() => validateDelegation(decode(value)));
  }
});

test("default profile uses direct work and no assignment protocol", async () => {
  const config = JSON.parse((await readFile("examples/opencode.jsonc", "utf8"))
    .split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n"));
  assert.deepEqual(Object.keys(config.agents), ["rings-one-ring", "rings-worker"]);
  assert.equal(config.agents["rings-worker"].model, "openai/gpt-6-luna#max");
  assert.equal(config.agents["rings-one-ring"].steps, undefined);
  assert.ok(!config.agents["rings-one-ring"].permissions.some((rule: { action: string }) => rule.action === "*"));
  assert.match(directInstructions, /Do not assign work to yourself/);
  assert.match(directInstructions, /Delivery is not human acceptance/);
  for (const profile of Object.values(config.agents) as Array<{ system?: string }>) {
    assert.equal(profile.system, undefined, "The plugin supplies policy once; profiles select models and permissions");
  }
});
