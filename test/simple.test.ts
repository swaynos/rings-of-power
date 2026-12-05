import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Cause, Effect } from "effect";
import { Tool } from "@opencode/plugin/effect";
import { asToolError, directInstructions, isSupportedOpenCodeVersion, roleAgents } from "../src/plugin.js";

test("version check accepts OpenCode >=2.3.0 and rejects earlier or invalid versions", () => {
  for (const version of ["2.3.0", "2.3.1-rc.1", "2.4.0-beta.1", "2.4.1", "v2.4.1", "3.0.0", "3.1.0-rc.1"]) {
    assert.equal(isSupportedOpenCodeVersion(version), true, `Expected ${version} to be supported`);
  }
  for (const version of ["1.9.9", "2.0.0", "2.2.9", "2.3.0-rc.1", "0.9.0", "", "invalid", "2.4"]) {
    assert.equal(isSupportedOpenCodeVersion(version), false, `Expected ${version} to be rejected`);
  }
});

test("tool error conversion retains native denial feedback and interruptions", async () => {
  const denied = new Tool.Error({ message: "Scope denied", metadata: { reason: "policy" } });
  const exit = await Effect.runPromiseExit(asToolError(Effect.fail(denied)));
  assert.equal(exit._tag, "Failure");
  if (exit._tag === "Failure") assert.equal(Cause.squash(exit.cause), denied);
  const interrupted = await Effect.runPromiseExit(asToolError(Effect.interrupt));
  assert.equal(interrupted._tag, "Failure");
  if (interrupted._tag === "Failure") assert.ok(Cause.hasInterrupts(interrupted.cause));
  const signal = { _tag: "HostControlFlow" };
  const defect = await Effect.runPromiseExit(asToolError(Effect.die(signal)));
  assert.equal(defect._tag, "Failure");
  if (defect._tag === "Failure") assert.equal(Cause.squash(defect.cause), signal);
  const syntax = await Effect.runPromiseExit(asToolError(Effect.sync(() => JSON.parse("{"))));
  assert.equal(syntax._tag, "Failure");
  if (syntax._tag === "Failure") assert.ok(Cause.squash(syntax.cause) instanceof Tool.Error);
});

test("profiles add no permission rules, model lock-in, step limit, or direct-work preference", async () => {
  const config = JSON.parse((await readFile("examples/opencode.jsonc", "utf8"))
    .split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n"));
  assert.equal(config.agents["ash-nazg"].hidden, false);
  assert.ok(config.experimental.subagent_depth >= 2);
  assert.deepEqual(Object.keys(config.agents).filter((id) => id !== "ash-nazg").sort(), [...roleAgents].sort());
  const names: Record<string, string> = {
    "ash-nazg": "Ash nazg - coordinator",
    "rings-worker": "Nine - worker",
    "rings-owner": "Seven - owner",
    "rings-nenya": "Nenya - value",
    "rings-vilya": "Vilya - reasoning",
    "rings-narya": "Narya - cohesion",
    "rings-wizard": "Wizard - tie-breaker",
  };
  for (const [id, name] of Object.entries(names)) assert.ok(config.agents[id].description.startsWith(`${name}.`), id);
  for (const [id, profile] of Object.entries(config.agents) as Array<[string, { hidden?: boolean; mode: string }]>) {
    if (id === "ash-nazg") continue;
    assert.equal(profile.hidden, true, `${id} must be hidden from human selection`);
    assert.equal(profile.mode, "subagent");
  }
  assert.match(directInstructions, /Choose direct work or delegation/);
  assert.match(directInstructions, /plain-text objectives/);
  assert.doesNotMatch(directInstructions, /by default|Do not use other delegation/);
  for (const profile of Object.values(config.agents) as Array<{ system?: string; permissions?: unknown; model?: string; steps?: number }>) {
    assert.equal(profile.system, undefined);
    assert.equal(profile.permissions, undefined);
    assert.equal(profile.model, undefined);
    assert.equal(profile.steps, undefined);
  }
});

test("optional model example specifies only the intended role models", async () => {
  const config = JSON.parse((await readFile("examples/coordination.jsonc", "utf8"))
    .split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n"));
  assert.deepEqual(config.agents, {
    "ash-nazg": { model: "openai/gpt-6.1-sol#max" },
    "rings-owner": { model: "openai/gpt-6.1-terra#high" },
    "rings-worker": { model: "openai/gpt-6-luna#max" },
    "rings-wizard": { model: "openai/gpt-6.1-sol#max" },
  });
});
