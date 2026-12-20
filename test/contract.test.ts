import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Cause, Effect } from "effect";
import { Tool } from "@opencode/plugin/effect";
import { asToolError, compatibility, isSupportedOpenCodeVersion, nativeValidation, roleAgents } from "../src/plugin.js";
import { instructions } from "../src/roles.js";

const jsonc = (text: string) => JSON.parse(text.split("\n").filter(line => !line.trimStart().startsWith("//")).join("\n"));
test("the delivered configuration has one visible identity, seven explicit internal models, and native depth three", async () => {
  const config = jsonc(await readFile("examples/opencode.jsonc", "utf8"));
  assert.equal(config.experimental.subagent_depth, 3);
  assert.deepEqual(Object.keys(config.agents).sort(), ["ash-nazg", ...roleAgents].sort());
  assert.equal(config.agents["ash-nazg"].mode, "primary"); assert.equal(config.agents["ash-nazg"].hidden, false);
  for (const role of roleAgents) { assert.ok(config.agents[role].model); assert.equal(config.agents[role].mode, "subagent"); assert.equal(config.agents[role].hidden, true); assert.equal(config.agents[role].permissions, undefined); }
  assert.match(instructions["ash-nazg"]!, /one human-facing identity/);
  assert.match(instructions["rings-game-master"]!, /invites all Three automatically/);
});
test("the current runtime contract accepts stable V2 releases from 2.6.5 only", () => {
  for (const v of ["2.6.5", "v2.6.5", "2.6.6", "2.6.12", "2.7.0", "2.10.0", "2.6.5+build"]) assert.equal(isSupportedOpenCodeVersion(v), true, v);
  for (const v of ["2.3.0", "2.4.3", "2.5.0", "2.6.4", "2.6.5-rc.1", "3.0.0", "invalid"]) assert.equal(isSupportedOpenCodeVersion(v), false, v);
});
test("Doctor distinguishes current 2.6.5 reliability, retained historical checks and unknown versions", () => {
  assert.equal(compatibility.tested, "2.4.5", "Do not rewrite prior tested-version history");
  assert.equal(compatibility.previousReliabilityTested, "2.4.3");
  const local = nativeValidation("2.6.5");
  assert.equal(local.issue, undefined);
  assert.match(local.note, /Local reliability checks passed/);
  assert.match(local.note, /do not establish paid-model release acceptance/);
  assert.equal(nativeValidation("2.4.5").issue, undefined);
  assert.match(nativeValidation("2.4.3").note, /Historical local reliability/);
  assert.match(nativeValidation("2.4.4").issue!, /no recorded native validation/);
  assert.match(nativeValidation("2.5.0").issue!, /no recorded native validation/);
});
test("native denial feedback and interruption are not converted into successful tool output", async () => {
  const denied = new Tool.Error({ message: "Scope denied" });
  const error = await Effect.runPromiseExit(asToolError(Effect.fail(denied)));
  assert.equal(error._tag, "Failure"); if (error._tag === "Failure") assert.equal(Cause.squash(error.cause), denied);
  const stop = await Effect.runPromiseExit(asToolError(Effect.interrupt)); assert.equal(stop._tag, "Failure"); if (stop._tag === "Failure") assert.ok(Cause.hasInterrupts(stop.cause));
});
test("the current runtime does not register the retired optional review tool", async () => {
  const source = await readFile("src/plugin.ts", "utf8");
  assert.doesNotMatch(source, /name: "review",/);
  assert.doesNotMatch(source, /Consult persistent Elven reviewers/);
  assert.match(source, /native\.execute/);
});


test("read-only and stopped role instructions select direct safe control, not generic code execution", () => {
  assert.match(instructions["ash-nazg"]!, /rings_control/);
  assert.match(instructions["ash-nazg"]!, /action=classify/);
  for (const instruction of Object.values(instructions)) assert.match(instruction, /read-only or stopped.*rings_control/);
});
