import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { chain } from "./chain.js";
import { fixture, model, ownerAgent, response, roleModel } from "./fixture.js";

const location = (directory: string) => Location.Ref.make({ directory: AbsolutePath.make(directory) });
const workerRequest = (body: unknown) => JSON.stringify(body).includes("Complete the assignment. Discover files");

test("two subagent builders run in parallel while their controller finishes independent work", { timeout: 30000 }, async () => {
  const both = Deferred.makeUnsafe<void>();
  const release = Deferred.makeUnsafe<void>();
  const resumed = Deferred.makeUnsafe<void>();
  let active = 0; let requests = 0; let step = 0;
  const f = await fixture(async (body) => {
    if (workerRequest(body)) {
      if (++active === 2) Effect.runSync(Deferred.succeed(both, undefined));
      await Effect.runPromise(Deferred.await(release));
      return response(++requests);
    }
    const index = ++step;
    if (index > 3) Effect.runSync(Deferred.succeed(resumed, undefined));
    return response(++requests, index <= 2
      ? {
        name: "subagent", arguments: {
          agent: "rings-worker", description: `Task ${index}`, prompt: `Independent assignment ${index}`,
        }
      }
      : undefined);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Start two independent assignments." });
    yield* Deferred.await(both).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const children = sessions.data.filter((session: Session.Info) => session.parentID === owner.id);
    assert.equal(children.length, 2);
    assert.ok(children.every((child: Session.Info) => child.outcome === undefined));
    assert.equal(step, 3, "The controller can finish independent work before its children");
    yield* Deferred.succeed(release, undefined);
    for (const child of children) yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    yield* Deferred.await(resumed).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    for (const child of children) {
      assert.equal((yield* host.session.get({ sessionID: child.id })).outcome, "succeeded");
    }
  })));
});

for (const idle of [false, true]) {
  test(`${idle ? "idle rings-stop" : "native Stop"} cancels owned subagent work without a completion restart`, { timeout: 30000 }, async () => {
    const waiting = Deferred.makeUnsafe<void>();
    const parentWaiting = Deferred.makeUnsafe<void>();
    let requests = 0; let step = 0;
    const f = await fixture(async (body, request) => {
      const index = ++requests;
      if (workerRequest(body) || !idle && step === 1) {
        Effect.runSync(Deferred.succeed(workerRequest(body) ? waiting : parentWaiting, undefined));
        return new Promise<Response>((_, reject) => {
          if (request.signal.aborted) reject(new Error("Stopped"));
          else request.signal.addEventListener("abort", () => reject(new Error("Stopped")), { once: true });
        });
      }
      return response(index, ++step === 1
        ? {
          name: "subagent", arguments: {
            agent: "rings-worker", description: "Long task", prompt: "Long running investigation",
          }
        }
        : undefined);
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
      yield* host.session.prompt({ sessionID: owner.id, text: "Start an investigation." });
      yield* Deferred.await(waiting).pipe(Effect.timeout("5 seconds"));
      if (idle) {
        yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
        yield* host.session.command({ sessionID: owner.id, name: "rings-stop", text: "" });
      } else {
        yield* Deferred.await(parentWaiting).pipe(Effect.timeout("5 seconds"));
        yield* host.session.interrupt({ sessionID: owner.id, resume: false });
      }
      const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
      const child = sessions.data.find((session: Session.Info) => session.parentID === owner.id);
      assert.ok(child);
      yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal((yield* host.session.get({ sessionID: child.id })).outcome, "interrupted");
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal((yield* host.session.get({ sessionID: owner.id })).metadata?.ringsControl?.stopped, true);
    })));
  });
}

test("reload preserves native child sessions without replaying prompts", { timeout: 30000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => response(++requests));
  let ownerID!: Session.ID;
  let childID!: Session.ID;
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    ownerID = owner.id;
    const child = yield* host.session.create({
      parentID: owner.id,
      agent: ownerAgent,
      model,
      location: location(f.directory),
    });
    childID = child.id;
  })));
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const child = yield* host.session.get({ sessionID: childID });
    assert.equal(child.parentID, ownerID);
    assert.equal(requests, 0);
  })));
});

for (const idle of [false, true]) {
  test(`${idle ? "idle rings-stop" : "native Stop"} interrupts both descendants without waking the stopped controller while an unrelated workflow finishes`, { timeout: 30000 }, async () => {
    const stoppedControllerInFlight = Deferred.makeUnsafe<void>();
    const stoppedOwnerInFlight = Deferred.makeUnsafe<void>();
    const stoppedGrandchildInFlight = Deferred.makeUnsafe<void>();
    const unrelatedWorkerInFlight = Deferred.makeUnsafe<void>();
    const neverReleased = Deferred.makeUnsafe<void>();
    const releaseUnrelated = Deferred.makeUnsafe<void>();
    const unrelatedDone = Deferred.makeUnsafe<void>();

    const script = chain({
      "stopped-controller": {
        role: "ash-nazg",
        match: /Stopped workflow/,
        steps: [
          {
            calls: [
              {
                name: "subagent",
                arguments: {
                  agent: "rings-owner",
                  description: "Nested sub-goal",
                  prompt: "Stopped owner: delegate nested worker.",
                },
              },
            ],
          },
          idle
            ? { text: "Stopped controller waiting while idle." }
            : {
              onStart: () => Effect.runSync(Deferred.succeed(stoppedControllerInFlight, undefined)),
              holdUntil: neverReleased,
              text: "Should be interrupted.",
            },
        ],
      },
      "stopped-owner": {
        role: "rings-owner",
        match: /Stopped owner/,
        steps: [
          {
            calls: [
              {
                name: "subagent",
                arguments: {
                  agent: "rings-worker",
                  description: "Nested worker",
                  prompt: "Stopped grandchild worker task.",
                },
              },
            ],
          },
          {
            onStart: () => Effect.runSync(Deferred.succeed(stoppedOwnerInFlight, undefined)),
            holdUntil: neverReleased,
            text: "Should be interrupted.",
          },
        ],
      },
      "stopped-grandchild": {
        role: "rings-worker",
        match: /Stopped grandchild/,
        steps: [
          {
            onStart: () => Effect.runSync(Deferred.succeed(stoppedGrandchildInFlight, undefined)),
            holdUntil: neverReleased,
            text: "Should be interrupted.",
          },
        ],
      },
      "unrelated-controller": {
        role: "ash-nazg",
        match: /Unrelated workflow/,
        steps: [
          {
            calls: [
              {
                name: "subagent",
                arguments: {
                  agent: "rings-worker",
                  description: "Unrelated worker",
                  prompt: "Unrelated worker task.",
                },
              },
            ],
          },
          { text: "Unrelated controller waiting." },
          {
            expect: ({ lastUserText }) => assert.match(lastUserText, /Unrelated worker completed/),
            onStart: () => Effect.runSync(Deferred.succeed(unrelatedDone, undefined)),
            text: "Unrelated workflow finished.",
          },
        ],
      },
      "unrelated-worker": {
        role: "rings-worker",
        match: /Unrelated worker/,
        steps: [
          {
            onStart: () => Effect.runSync(Deferred.succeed(unrelatedWorkerInFlight, undefined)),
            holdUntil: releaseUnrelated,
            text: "Unrelated worker completed.",
          },
        ],
      },
    });

    const f = await fixture(script.fetch);
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const stoppedController = yield* host.session.create({
        agent: ownerAgent,
        model: roleModel("ash-nazg"),
        location: location(f.directory),
      });
      const unrelatedController = yield* host.session.create({
        agent: ownerAgent,
        model: roleModel("ash-nazg"),
        location: location(f.directory),
      });

      yield* host.session.prompt({ sessionID: stoppedController.id, text: "Stopped workflow: run owner and grandchild." });
      yield* host.session.prompt({ sessionID: unrelatedController.id, text: "Unrelated workflow: run independent worker." });

      yield* Deferred.await(stoppedOwnerInFlight).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(stoppedGrandchildInFlight).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(unrelatedWorkerInFlight).pipe(Effect.timeout("5 seconds"));

      if (idle) {
        yield* host.session.wait({ sessionID: stoppedController.id }).pipe(Effect.timeout("5 seconds"));
      } else {
        yield* Deferred.await(stoppedControllerInFlight).pipe(Effect.timeout("5 seconds"));
      }
      yield* host.session.wait({ sessionID: unrelatedController.id }).pipe(Effect.timeout("5 seconds"));

      if (idle) {
        yield* host.session.command({ sessionID: stoppedController.id, name: "rings-stop", text: "" });
      } else {
        yield* host.session.interrupt({ sessionID: stoppedController.id, resume: false });
      }

      const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
      const stoppedOwner = sessions.find((s) => s.parentID === stoppedController.id && s.agent === "rings-owner");
      assert.ok(stoppedOwner, "Expected stopped rings-owner descendant");
      const stoppedGrandchild = sessions.find((s) => s.parentID === stoppedOwner.id && s.agent === "rings-worker");
      assert.ok(stoppedGrandchild, "Expected stopped rings-worker grandchild");
      const unrelatedWorker = sessions.find((s) => s.parentID === unrelatedController.id && s.agent === "rings-worker");
      assert.ok(unrelatedWorker, "Expected unrelated rings-worker session");

      yield* host.session.wait({ sessionID: stoppedOwner.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: stoppedGrandchild.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: stoppedController.id }).pipe(Effect.timeout("5 seconds"));

      assert.equal((yield* host.session.get({ sessionID: stoppedOwner.id })).outcome, "interrupted");
      assert.equal((yield* host.session.get({ sessionID: stoppedGrandchild.id })).outcome, "interrupted");
      const stoppedInfo = yield* host.session.get({ sessionID: stoppedController.id });
      assert.equal((stoppedInfo.metadata?.ringsControl as { stopped?: boolean } | undefined)?.stopped, true);
      if (!idle) assert.equal(stoppedInfo.outcome, "interrupted");
      assert.equal((yield* host.session.get({ sessionID: unrelatedWorker.id })).outcome, undefined);

      yield* Deferred.succeed(releaseUnrelated, undefined);
      yield* Deferred.await(unrelatedDone).pipe(Effect.timeout("10 seconds"));
      yield* host.session.wait({ sessionID: unrelatedWorker.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: unrelatedController.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: stoppedOwner.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: stoppedController.id }).pipe(Effect.timeout("5 seconds"));

      assert.equal((yield* host.session.get({ sessionID: unrelatedWorker.id })).outcome, "succeeded");
      assert.equal((yield* host.session.get({ sessionID: unrelatedController.id })).outcome, "succeeded");
      assert.equal(script.history.filter((h) => h.actor === "stopped-controller").length, 2);
      assert.equal(script.history.filter((h) => h.actor === "stopped-owner").length, 2);
      script.assertComplete();
    })));
  });
}

test("reload causes zero provider requests and follow-up reuses the reviewer with prior exchange once", { timeout: 30000 }, async () => {
  const phase1Done = Deferred.makeUnsafe<void>();
  const phase2Done = Deferred.makeUnsafe<void>();
  const countOccurrences = (text: string, needle: string) => text.split(needle).length - 1;

  const script = chain({
    "ash-nazg": [
      {
        calls: [{ name: "rings_review", arguments: { perspective: "vilya", prompt: "Initial reload check: verify discount order." } }],
      },
      { text: "Waiting for initial Vilya review." },
      {
        expect: ({ lastUserText }) => assert.match(lastUserText, /Initial Vilya verdict: apply discount before tax/),
        onStart: () => Effect.runSync(Deferred.succeed(phase1Done, undefined)),
        text: "Phase 1 complete.",
      },
      {
        calls: [{ name: "rings_review", arguments: { perspective: "vilya", prompt: "Post-reload follow-up: check tax-exempt case." } }],
      },
      { text: "Waiting for post-reload Vilya review." },
      {
        expect: ({ lastUserText }) => assert.match(lastUserText, /Follow-up Vilya verdict: tax-exempt preserves discount/),
        onStart: () => Effect.runSync(Deferred.succeed(phase2Done, undefined)),
        text: "Phase 2 complete.",
      },
    ],
    "rings-vilya": [
      {
        expect: ({ userMessages }) => assert.equal(userMessages.length, 1),
        text: "Initial Vilya verdict: apply discount before tax.",
      },
      {
        expect: ({ userMessages, input }) => {
          assert.equal(userMessages.length, 2);
          assert.equal(userMessages.filter((m) => m.includes("Initial reload check: verify discount order.")).length, 1);
          assert.equal(userMessages.filter((m) => m.includes("Post-reload follow-up: check tax-exempt case.")).length, 1);
          assert.equal(countOccurrences(JSON.stringify(input), "Initial Vilya verdict: apply discount before tax."), 1);
        },
        text: "Follow-up Vilya verdict: tax-exempt preserves discount.",
      },
    ],
  });

  const f = await fixture(script.fetch);
  let ownerID!: Session.ID;
  let reviewerID!: Session.ID;
  let requestsBeforeReload = 0;

  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    ownerID = owner.id;
    yield* host.session.prompt({ sessionID: owner.id, text: "Consult Vilya before reload." });
    yield* Deferred.await(phase1Done).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));

    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const reviewer = sessions.find((s) => s.parentID === owner.id && s.agent === "rings-vilya");
    assert.ok(reviewer, "Expected Vilya session before reload");
    reviewerID = reviewer.id;
    yield* host.session.wait({ sessionID: reviewer.id }).pipe(Effect.timeout("5 seconds"));
    requestsBeforeReload = script.history.length;
  })));

  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const reviewer = yield* host.session.get({ sessionID: reviewerID });
    assert.equal(reviewer.parentID, ownerID);
    yield* host.session.wait({ sessionID: ownerID }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: reviewerID }).pipe(Effect.timeout("5 seconds"));
    assert.equal(script.history.length, requestsBeforeReload, "Reopening must cause zero provider requests");

    yield* host.session.prompt({ sessionID: ownerID, text: "Ask Vilya a post-reload follow-up on tax-exempt items." });
    yield* Deferred.await(phase2Done).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: ownerID }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: reviewerID }).pipe(Effect.timeout("5 seconds"));

    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const vilyaSessions = sessions.filter((s) => s.parentID === ownerID && s.agent === "rings-vilya");
    assert.equal(vilyaSessions.length, 1);
    assert.equal(vilyaSessions[0]?.id, reviewerID);
    script.assertComplete();
  })));
});
