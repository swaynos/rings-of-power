import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Effect, Exit, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { join } from "node:path";
import { fixture, ownerAgent, roleModel, response } from "./fixture.js";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { commandOutcome } from "../src/command-outcome.js";

test("recovery results are readable after context failure without model execution", { timeout: 20000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => response(++requests), { plugins: [Plugin.define({
    id: "general-recovery-contract",
    effect: ctx => Effect.gen(function* () {
      yield* ctx.session.hook("context", () => Effect.die(new Error("FIXTURE_CONTEXT_FAILED")));
      yield* ctx.command.transform(editor => editor.add({
        name: "probe-recovery", description: "General recovery fixture",
        execute: ({ sessionID }) => commandOutcome(ctx.session, sessionID, "probe-recovery", Effect.succeed("RECOVERY_SUCCEEDED")),
      }));
    }),
  })] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"),
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Fail context preparation." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"), Effect.exit);
    assert.equal((yield* host.session.get({ sessionID: root.id })).outcome, "failed");
    yield* host.session.command({ sessionID: root.id, name: "probe-recovery", text: "" }).pipe(Effect.timeout("5 seconds"));
    const session = yield* host.session.get({ sessionID: root.id });
    assert.equal(requests, 0);
    const result = session.metadata?.commandOutcome as { state: string; text: string } | undefined;
    assert.equal(result?.state, "succeeded", "success must be independently readable, not only queued");
    assert.equal(result?.text, "RECOVERY_SUCCEEDED");
  })));
});

test("actual resource-clear refusal is typed and identifies the owner even from a fork", { timeout: 20000 }, async () => {
  const f = await fixture(async () => { throw new Error("No inference permitted"); });
  const store = new Store(join(f.root, "council.sqlite"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const location = Location.Ref.make({ directory: AbsolutePath.make(f.directory) });
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location });
      // Mount the plugin before seeding its isolated store.
      yield* host.session.command({ sessionID: root.id, name: "rings-doctor", text: "" });
      const w = new Engine(store).start(root.id, f.directory, {
        source: "human", text: "Recovery fixture", interpretation: "Inspect", constraints: "No dispatch", acceptance: "Typed refusal",
      }, "start");
      const fork = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location });
      for (const sessionID of [root.id, fork.id]) {
        const result = yield* host.session.command({ sessionID, name: "rings-resource-clear", text: "" }).pipe(Effect.timeout("5 seconds"), Effect.exit);
        assert.ok(Exit.isFailure(result));
        if (Exit.isFailure(result)) {
          const error = Cause.squash(result.cause);
          assert.ok(!Cause.hasDies(result.cause), "expected refusal must not become a defect");
          // SDK wraps native command errors in ClientError; inspect its typed cause.
          const detail = JSON.stringify(error);
          assert.ok(detail.includes(w.id), detail);
          assert.ok(detail.includes(root.id), detail);
        }
        assert.equal(store.get(w.id)!.state, "active");
      }
    })));
  } finally { store.close(); }
});
