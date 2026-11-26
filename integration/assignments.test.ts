import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, model, ownerAgent, response } from "./fixture.js";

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
      ? { name: "subagent", arguments: {
          agent: "rings-worker", description: `Task ${index}`, prompt: `Independent assignment ${index}`,
        } }
      : undefined);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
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
        ? { name: "subagent", arguments: {
            agent: "rings-worker", description: "Long task", prompt: "Long running investigation",
          } }
        : undefined);
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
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
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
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
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const child = yield* host.session.get({ sessionID: childID });
    assert.equal(child.parentID, ownerID);
    assert.equal(requests, 0);
  })));
});
