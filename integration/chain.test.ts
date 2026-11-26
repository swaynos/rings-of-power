import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, type Scope } from "effect";
import type { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { chain } from "./chain.js";
import { fixture, ownerAgent, roleModel } from "./fixture.js";

const location = (directory: string) => Location.Ref.make({ directory: AbsolutePath.make(directory) });

test("chain supports multi-call turns and propagates custom text from multiple reviewers", { timeout: 30000 }, async () => {
  const releaseVilya = Deferred.makeUnsafe<void>();
  const done = Deferred.makeUnsafe<void>();

  const script = chain({
    "ash-nazg": [
      {
        calls: [
          { name: "rings_review", arguments: { perspective: "nenya", prompt: "Inspect essential value." } },
          { name: "rings_review", arguments: { perspective: "vilya", prompt: "Inspect edge-case assumptions." } },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          assert.equal(lastToolOutputs.length, 2);
        },
        text: "Waiting for Nenya and Vilya.",
      },
      {
        expect: ({ lastUserText }) => {
          assert.match(lastUserText, /keep core numeric API clean/);
        },
        onStart: () => Effect.runSync(Deferred.succeed(releaseVilya, undefined)),
        text: "Noted Nenya; waiting for Vilya.",
      },
      {
        expect: ({ lastUserText, input }) => {
          assert.match(lastUserText, /edge case on zero price/);
          assert.match(JSON.stringify(input), /keep core numeric API clean/);
        },
        onStart: () => Effect.runSync(Deferred.succeed(done, undefined)),
        text: "Both reviews integrated.",
      },
    ],
    "rings-nenya": [
      { text: "Nenya finding: keep core numeric API clean." },
    ],
    "rings-vilya": [
      {
        holdUntil: releaseVilya,
        text: "Vilya finding: edge case on zero price.",
      },
    ],
  });

  const f = await fixture(script.fetch);
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Consult Nenya and Vilya in parallel." });
    yield* Deferred.await(done).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    for (const role of ["rings-nenya", "rings-vilya"]) {
      const reviewer = sessions.find((s) => s.parentID === owner.id && s.agent === role);
      assert.ok(reviewer, `Expected ${role} session`);
      yield* host.session.wait({ sessionID: reviewer.id }).pipe(Effect.timeout("5 seconds"));
    }
    script.assertComplete();
  })));
});

test("chain records assertion failures, extra turns, and unconsumed scripted turns", async () => {
  const makeRequest = (model: string, userText: string) => {
    const body = {
      model,
      input: [{ type: "message", role: "user", content: [{ type: "input_text", text: userText }] }],
      tools: [],
    };
    return {
      body,
      request: new Request("http://fixture.invalid/v1/responses", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    };
  };

  // 1. expect() failure is recorded and surfaced by assertComplete()
  const expectScript = chain({
    "ash-nazg": [
      {
        expect: ({ firstUserText }) => assert.match(firstUserText, /missing phrase/),
        text: "ok",
      },
    ],
  });
  const req1 = makeRequest("ash-nazg", "actual prompt");
  await assert.rejects(expectScript.fetch(req1.body, req1.request), /\[ash-nazg turn #1\]/);
  assert.equal(expectScript.errors.length, 1);
  assert.throws(() => expectScript.assertComplete(), /\[ash-nazg turn #1\]/);

  // 2. extra turn beyond scripted steps throws and fails assertComplete()
  const extraScript = chain({
    "ash-nazg": [{ text: "first only" }],
  });
  const req2a = makeRequest("ash-nazg", "turn 1");
  const req2b = makeRequest("ash-nazg", "turn 2");
  await extraScript.fetch(req2a.body, req2a.request);
  await assert.rejects(extraScript.fetch(req2b.body, req2b.request), /Unexpected extra turn #2 for actor "ash-nazg"/);
  assert.throws(() => extraScript.assertComplete(), /Unexpected extra turn #2 for actor "ash-nazg"/);

  // 3. unconsumed turns fail assertComplete()
  const unconsumedScript = chain({
    "ash-nazg": [{ text: "step 1" }, { text: "step 2" }],
  });
  const req3 = makeRequest("ash-nazg", "turn 1");
  await unconsumedScript.fetch(req3.body, req3.request);
  assert.deepEqual(unconsumedScript.remaining(), [{ actor: "ash-nazg", remaining: 1 }]);
  assert.throws(() => unconsumedScript.assertComplete(), /Unconsumed scripted turns: ash-nazg \(1 left\)/);
});

test("chain holdUntil gate respects AbortSignal on idle rings-stop cancellation", { timeout: 30000 }, async () => {
  const workerStarted = Deferred.makeUnsafe<void>();
  const neverReleased = Deferred.makeUnsafe<void>();

  const script = chain({
    "ash-nazg": [
      {
        calls: [
          {
            name: "subagent",
            arguments: { agent: "rings-worker", description: "Long worker", prompt: "Wait on gate." },
          },
        ],
      },
      { text: "Waiting for worker." },
    ],
    "rings-worker": [
      {
        onStart: () => Effect.runSync(Deferred.succeed(workerStarted, undefined)),
        holdUntil: neverReleased,
        text: "Should never complete.",
      },
    ],
  });

  const f = await fixture(script.fetch);
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({ sessionID: owner.id, text: "Start worker and wait." });
    yield* Deferred.await(workerStarted).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.command({ sessionID: owner.id, name: "rings-stop", text: "" });
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const child = sessions.find((s) => s.parentID === owner.id);
    assert.ok(child);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: child.id })).outcome, "interrupted");
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: owner.id })).metadata?.ringsControl?.stopped, true);
    script.assertComplete();
  })));
});
