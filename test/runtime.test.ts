import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Effect } from "effect";
import { Tool } from "@opencode/plugin/effect";
import { asToolError } from "../src/runtime.js";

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
