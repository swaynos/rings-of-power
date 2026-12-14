import test from "node:test";
import assert from "node:assert/strict";
import { Effect, Exit } from "effect";
import { nativeIdleProof } from "../src/native-lifecycle.js";

const clock = (value: unknown) => Number(value);
test("native idle proof accepts an idle projection without a join", async () => {
  let joins = 0;
  const result = await Effect.runPromise(nativeIdleProof(() => Effect.succeed({ time: { busy: 1, idle: 2 } }), () => Effect.sync(() => { joins++; }), clock));
  assert.equal(result, true); assert.equal(joins, 0);
});
test("a positive native coordinator join can disprove the same stale busy epoch", async () => {
  let reads = 0, joins = 0;
  const result = await Effect.runPromise(nativeIdleProof(() => Effect.sync(() => { reads++; return { time: { busy: 20, idle: 10 } }; }), () => Effect.sync(() => { joins++; }), clock));
  assert.equal(result, true); assert.equal(reads, 2); assert.equal(joins, 1);
});
test("a newer native busy epoch invalidates an earlier completed join", async () => {
  let reads = 0;
  const result = await Effect.runPromise(nativeIdleProof(() => Effect.sync(() => ({ time: { busy: reads++ ? 21 : 20, idle: 10 } })), () => Effect.void, clock));
  assert.equal(result, false);
});
test("a still-running coordinator times out without a second inspection or authority", async () => {
  let reads = 0;
  const result = await Effect.runPromise(nativeIdleProof(() => Effect.sync(() => { reads++; return { time: { busy: 20, idle: 10 } }; }), () => Effect.never, clock));
  assert.equal(result, false); assert.equal(reads, 1);
});
test("a native wait failure is never converted into idle", async () => {
  const result = await Effect.runPromise(Effect.exit(nativeIdleProof(() => Effect.succeed({ time: { busy: 20, idle: 10 } }), () => Effect.fail(new Error("Unknown native wait outcome")), clock)));
  assert.ok(Exit.isFailure(result));
});
