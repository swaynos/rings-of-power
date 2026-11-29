import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, type Scope } from "effect";
import { Agent } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { chain } from "./chain.js";
import { fixture, model, ownerAgent, response, fixed, roleModel } from "./fixture.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Session } from "@opencode/schema/session";

const location = (directory: string) => Location.Ref.make({ directory: AbsolutePath.make(directory) });

for (const role of ["rings-owner", "rings-nenya", "rings-wizard"]) {
  test(`${role} retains native capabilities without blocking gates`, { timeout: 30000 }, async () => {
    let requests = 0;
    const f = await fixture(async (body) => {
      const tools = (body.tools ?? []).map((tool: { name: string }) => tool.name);
      assert.ok(tools.includes("shell") && tools.includes("read") && tools.includes("write") && tools.includes("subagent"));
      return response(++requests, requests === 1
        ? { name: "write", arguments: { path: "invoice.mjs", content: fixed } } : undefined);
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const owner = yield* host.session.create({ agent: Agent.ID.make(role), model, location: location(f.directory) });
      yield* host.session.prompt({ sessionID: owner.id, text: "Investigate and correct the issue." });
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    })));
  });
}

test("three reviewer identities persist per controller with plain-text prompts; Wizards start fresh via subagent", { timeout: 30000 }, async () => {
  let requests = 0;
  const actions: Array<{ name: string; arguments: unknown }> = [
    { name: "rings_review", arguments: { prompt: "Check essential value.", perspective: "nenya" } },
    { name: "rings_review", arguments: { prompt: "Check assumptions.", perspective: "vilya" } },
    { name: "rings_review", arguments: { prompt: "Check cohesion.", perspective: "narya" } },
  ];
  const f = await fixture(async (body) => {
    const owner = JSON.stringify(body).includes("You are Ash nazg.");
    const call = owner ? actions.shift() : undefined;
    return response(++requests, call);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Use three independent perspectives." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    let sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const reviewers = sessions.filter((session) => ["rings-nenya", "rings-vilya", "rings-narya"].includes(session.agent ?? ""));
    assert.equal(reviewers.length, 3);
    for (const reviewer of reviewers) yield* host.session.wait({ sessionID: reviewer.id }).pipe(Effect.timeout("5 seconds"));

    actions.push({ name: "rings_review", arguments: { prompt: "Review the revised proposal.", perspective: "nenya" } });
    yield* host.session.prompt({ sessionID: owner.id, text: "Revise the Nenya investigation." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    assert.equal(sessions.filter((session) => session.agent === "rings-nenya").length, 1);
    const nenya = reviewers.find((session) => session.agent === "rings-nenya")!;
    yield* host.session.wait({ sessionID: nenya.id }).pipe(Effect.timeout("5 seconds"));
    const history = yield* host.session.context({ sessionID: nenya.id });
    assert.equal(history.filter((message: { type: string }) => message.type === "user").length, 2);
    assert.doesNotMatch(JSON.stringify(history), /\{"prompt":/);

    actions.push(
      { name: "subagent", arguments: { agent: "rings-wizard", description: "Dispute 1", prompt: "Investigate one disputed assumption." } },
      { name: "subagent", arguments: { agent: "rings-wizard", description: "Dispute 2", prompt: "Investigate another disputed assumption." } },
    );
    yield* host.session.prompt({ sessionID: owner.id, text: "Investigate two independent disputes." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const wizards = sessions.filter((session) => session.agent === "rings-wizard");
    assert.equal(wizards.length, 2);
    for (const wizard of wizards) {
      yield* host.session.wait({ sessionID: wizard.id }).pipe(Effect.timeout("5 seconds"));
      const entries = yield* host.session.instructions.entry.list({ sessionID: wizard.id });
      assert.equal(entries.length, 0, "Wizards start independent of stored plans or prior notes");
    }
  })));
});

test("rings-owner delegates nested tasks to rings-worker with subagent_depth >= 2", { timeout: 30000 }, async () => {
  let requests = 0; let rootStep = 0; let ownerStep = 0; let workerStep = 0;
  const f = await fixture(async (body) => {
    const text = JSON.stringify(body);
    if (text.includes("You are Ash nazg.")) {
      return response(++requests, ++rootStep === 1
        ? { name: "subagent", arguments: { agent: "rings-owner", description: "Own invoice outcome", prompt: "Deliver the invoice fix." } }
        : undefined);
    }
    if (text.includes("Own the sub-goal outcome")) {
      return response(++requests, ++ownerStep === 1
        ? { name: "subagent", arguments: { agent: "rings-worker", description: "Implement formula", prompt: "Write the fixed formula." } }
        : undefined);
    }
    return response(++requests, ++workerStep === 1
      ? { name: "write", arguments: { path: "invoice.mjs", content: fixed } } : undefined);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.prompt({ sessionID: root.id, text: "Coordinate the outcome." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const owner = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data
      .find((s: Session.Info) => s.agent === "rings-owner")!;
    assert.ok(owner);
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const worker = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data
      .find((s: Session.Info) => s.agent === "rings-worker")!;
    assert.ok(worker);
    assert.equal(worker.parentID, owner.id);
    yield* host.session.wait({ sessionID: worker.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
  })));
});

test("separate controllers get isolated reviewer sessions and follow-ups reuse only their own history", { timeout: 30000 }, async () => {
  const alphaFirstDone = Deferred.makeUnsafe<void>();
  const betaDone = Deferred.makeUnsafe<void>();
  const alphaFollowUpDone = Deferred.makeUnsafe<void>();

  const script = chain({
    "controller-a": {
      role: "ash-nazg",
      match: /Controller A/,
      steps: [
        {
          calls: [{ name: "rings_review", arguments: { perspective: "nenya", prompt: "Alpha review: check discount order." } }],
        },
        { text: "Waiting for Alpha review." },
        {
          expect: ({ lastUserText }) => {
            assert.match(lastUserText, /Alpha finding: keep discount before tax/);
            assert.doesNotMatch(lastUserText, /Beta/);
          },
          onStart: () => Effect.runSync(Deferred.succeed(alphaFirstDone, undefined)),
          text: "Noted Alpha finding.",
        },
        {
          calls: [{ name: "rings_review", arguments: { perspective: "nenya", prompt: "Alpha follow-up: confirm zero-tax edge case." } }],
        },
        { text: "Waiting for Alpha follow-up." },
        {
          expect: ({ lastUserText }) => {
            assert.match(lastUserText, /Alpha follow-up finding: zero tax preserves discount/);
            assert.doesNotMatch(lastUserText, /Beta/);
          },
          onStart: () => Effect.runSync(Deferred.succeed(alphaFollowUpDone, undefined)),
          text: "Done with Alpha.",
        },
      ],
    },
    "controller-b": {
      role: "ash-nazg",
      match: /Controller B/,
      steps: [
        {
          calls: [{ name: "rings_review", arguments: { perspective: "nenya", prompt: "Beta review: check cache eviction." } }],
        },
        { text: "Waiting for Beta review." },
        {
          expect: ({ lastUserText }) => {
            assert.match(lastUserText, /Beta finding: bound cache size/);
            assert.doesNotMatch(lastUserText, /Alpha/);
          },
          onStart: () => Effect.runSync(Deferred.succeed(betaDone, undefined)),
          text: "Noted Beta finding.",
        },
      ],
    },
    "nenya-a": {
      role: "rings-nenya",
      match: /Alpha review/,
      steps: [
        {
          expect: ({ userMessages, firstUserText }) => {
            assert.equal(userMessages.length, 1);
            assert.match(firstUserText, /Alpha review: check discount order/);
            assert.doesNotMatch(firstUserText, /Beta/);
          },
          text: "Alpha finding: keep discount before tax.",
        },
        {
          expect: ({ userMessages, firstUserText, lastUserText, input }) => {
            assert.equal(userMessages.length, 2);
            assert.match(firstUserText, /Alpha review: check discount order/);
            assert.match(lastUserText, /Alpha follow-up: confirm zero-tax edge case/);
            const serialized = JSON.stringify(input);
            assert.match(serialized, /Alpha finding: keep discount before tax/);
            assert.doesNotMatch(serialized, /Beta/);
          },
          text: "Alpha follow-up finding: zero tax preserves discount.",
        },
      ],
    },
    "nenya-b": {
      role: "rings-nenya",
      match: /Beta review/,
      steps: [
        {
          expect: ({ userMessages, firstUserText, input }) => {
            assert.equal(userMessages.length, 1);
            assert.match(firstUserText, /Beta review: check cache eviction/);
            assert.doesNotMatch(JSON.stringify(input), /Alpha/);
          },
          text: "Beta finding: bound cache size.",
        },
      ],
    },
  });

  const f = await fixture(script.fetch);
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controllerA = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    const controllerB = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({ sessionID: controllerA.id, text: "Controller A: review Alpha discount order." });
    yield* host.session.prompt({ sessionID: controllerB.id, text: "Controller B: review Beta cache eviction." });

    yield* Deferred.await(alphaFirstDone).pipe(Effect.timeout("10 seconds"));
    yield* Deferred.await(betaDone).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: controllerA.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: controllerB.id }).pipe(Effect.timeout("5 seconds"));

    let sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const nenyaSessions = sessions.filter((s) => s.agent === "rings-nenya");
    assert.equal(nenyaSessions.length, 2, "Separate controllers must get separate Nenya sessions");
    const nenyaA = nenyaSessions.find((s) => s.parentID === controllerA.id);
    const nenyaB = nenyaSessions.find((s) => s.parentID === controllerB.id);
    assert.ok(nenyaA, "Expected Nenya session for Controller A");
    assert.ok(nenyaB, "Expected Nenya session for Controller B");
    assert.notEqual(nenyaA.id, nenyaB.id);
    yield* host.session.wait({ sessionID: nenyaA.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: nenyaB.id }).pipe(Effect.timeout("5 seconds"));

    yield* host.session.prompt({ sessionID: controllerA.id, text: "Controller A follow-up: ask Nenya about zero-tax edge case." });
    yield* Deferred.await(alphaFollowUpDone).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: controllerA.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: nenyaA.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: nenyaB.id }).pipe(Effect.timeout("5 seconds"));

    sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const nenyaAfter = sessions.filter((s) => s.agent === "rings-nenya");
    assert.equal(nenyaAfter.length, 2, "Follow-up must reuse Controller A's reviewer session");
    assert.equal(nenyaAfter.find((s) => s.parentID === controllerA.id)?.id, nenyaA.id);

    const historyA = yield* host.session.context({ sessionID: nenyaA.id });
    assert.equal(historyA.filter((m: { type: string }) => m.type === "user").length, 2);
    assert.match(JSON.stringify(historyA), /Alpha/);
    assert.doesNotMatch(JSON.stringify(historyA), /Beta/);

    const historyB = yield* host.session.context({ sessionID: nenyaB.id });
    assert.equal(historyB.filter((m: { type: string }) => m.type === "user").length, 1);
    assert.match(JSON.stringify(historyB), /Beta/);
    assert.doesNotMatch(JSON.stringify(historyB), /Alpha/);

    script.assertComplete();
  })));
});
