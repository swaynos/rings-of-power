import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, Fiber } from "effect";
import { Session } from "@opencode/schema/session";
import { commandOutcome, type CommandOutcome } from "../src/command-outcome.js";
import { setupCommandOutcomes } from "../src/command-view.js";

function fixture() {
  let metadata: Record<string, unknown> = { unrelated: "preserved" };
  const sessions = {
    get: () => Effect.sync(() => ({ metadata })),
    update: (input: { metadata: Record<string, unknown> }) => Effect.sync(() => { metadata = input.metadata; }),
  };
  return { run: (name: string, work: Effect.Effect<string | void, unknown>) => commandOutcome(sessions as never, Session.ID.make("ses_receipts"), name, work),
    get: () => metadata.commandOutcome as CommandOutcome, metadata: () => metadata };
}

test("general command results survive lost caller responses; expected errors and defects remain distinct", async () => {
  const f = fixture(); let operations = 0;
  await Effect.runPromise(f.run("recover", Effect.sync(() => { operations++; return "Recovered"; })));
  const receipt = structuredClone(f.get());
  assert.equal(receipt.state, "succeeded");
  // Independent inspection, not reinvocation.
  assert.deepEqual(f.get(), receipt); assert.equal(operations, 1);
  assert.equal(f.metadata().unrelated, "preserved");
  await Effect.runPromise(f.run("refuse", Effect.fail(new Error("Stop owner=ses_root first"))).pipe(Effect.exit));
  assert.equal(f.get().state, "refused"); assert.match(f.get().text, /owner=ses_root/);
  await Effect.runPromise(f.run("defect", Effect.die(new Error("PRIVATE_INTERNAL_DETAIL"))).pipe(Effect.exit));
  assert.equal(f.get().state, "unknown"); assert.doesNotMatch(f.get().text, /PRIVATE_INTERNAL_DETAIL/);
  assert.ok(f.get().id);
});

test("interruption records unknown; duplicate admission is refused, but a separate Stop command stays available", async () => {
  const f = fixture(); let operations = 0;
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const fiber = yield* Effect.forkChild(f.run("recover", Effect.gen(function* () {
      operations++; yield* Deferred.succeed(started, undefined); yield* Effect.never;
    })));
    yield* Deferred.await(started);
    const duplicate = yield* f.run("recover", Effect.sync(() => { operations++; })).pipe(Effect.exit);
    assert.equal(duplicate._tag, "Failure"); assert.equal(operations, 1);
    yield* f.run("stop", Effect.succeed("Stop saved; cancellation not confirmed"));
    yield* Fiber.interrupt(fiber);
    const outcomes = f.metadata().commandOutcomes as Record<string, CommandOutcome>;
    assert.equal(outcomes.recover!.state, "unknown");
    assert.equal(outcomes.stop!.state, "succeeded");
  })));
});

test("TUI displays the durable result after a failed transport response and never retries", async () => {
  const layers: Array<() => any> = []; const alerts: any[] = []; let calls = 0, reads = 0;
  const receipt = { id: "receipt-new", command: "recover", state: "succeeded", text: "Recovered without inference" };
  const ctx = {
    keymap: { layer: (layer: () => any) => layers.push(layer) },
    client: { session: {
      command: async () => { calls++; throw new Error("Response lost"); },
      get: async () => ({ metadata: { commandOutcomes: ++reads === 1 ? {} : { recover: receipt } } }),
    } },
    ui: { router: { current: () => ({ type: "session", sessionID: "ses_root" }) },
      dialog: { alert: async (input: unknown) => { alerts.push(input); } } },
  };
  setupCommandOutcomes(ctx as never, ["recover"]);
  await layers[0]!().commands[0].run();
  assert.equal(calls, 1);
  assert.equal(alerts[0].title, "recover: succeeded");
  assert.match(alerts[0].message, /Recovered without inference/);
});

test("TUI never presents an old success as the result of a newly refused request", async () => {
  const layers: Array<() => any> = []; const alerts: any[] = [];
  const ctx = {
    keymap: { layer: (layer: () => any) => layers.push(layer) },
    client: { session: {
      command: async () => { throw new Error("Not admitted"); },
      get: async () => ({ metadata: { commandOutcomes: { recover: { id: "old", state: "succeeded", text: "OLD_SUCCESS" } } } }),
    } },
    ui: { router: { current: () => ({ type: "session", sessionID: "ses_root" }) }, dialog: { alert: async (input: unknown) => { alerts.push(input); } } },
  };
  setupCommandOutcomes(ctx as never, ["recover"]);
  await layers[0]!().commands[0].run();
  assert.equal(alerts[0].title, "recover: unknown");
  assert.doesNotMatch(alerts[0].message, /OLD_SUCCESS/);
});

test("a hung command reports unknown within the five-second observation budget without retry", { timeout: 10000 }, async () => {
  const layers: Array<() => any> = []; const alerts: any[] = []; let calls = 0;
  const ctx = {
    keymap: { layer: (layer: () => any) => layers.push(layer) },
    client: { session: {
      get: async () => ({ metadata: {} }),
      command: () => { calls++; return new Promise(() => {}); },
    } },
    ui: { router: { current: () => ({ type: "session", sessionID: "ses_root" }) },
      dialog: { alert: async (input: unknown) => { alerts.push(input); } } },
  };
  setupCommandOutcomes(ctx as never, ["recover"]);
  const start = performance.now();
  await layers[0]!().commands[0].run();
  assert.ok(performance.now() - start < 5500, "observation must be bounded (500 ms scheduling tolerance)");
  assert.equal(calls, 1);
  assert.equal(alerts[0].title, "recover: unknown");
  assert.match(alerts[0].message, /timed out/);
  assert.match(alerts[0].message, /No replay/);
});
