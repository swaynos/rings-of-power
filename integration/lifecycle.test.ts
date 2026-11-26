import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, type Scope } from "effect";
import { Agent } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, model, response } from "./fixture.js";

test("Rings suppresses native completion waking a stopped parent; explicit follow-ups still work", { timeout: 30000 }, async () => {
  const waiting = Deferred.makeUnsafe<void>();
  const finish = Deferred.makeUnsafe<void>();
  let requests = 0;
  const f = await fixture(async (body, request) => {
    const index = ++requests;
    if (JSON.stringify(body).includes("parent-in-flight")) {
      Effect.runSync(Deferred.succeed(waiting, undefined));
      // The completion notice arrives on the second parent request.
      if (index === 1) return new Promise<Response>((_, reject) => {
        request.signal.addEventListener("abort", () => reject(new Error("Stopped")), { once: true });
      });
    }
    if (JSON.stringify(body).includes("child-in-flight")) await Effect.runPromise(Deferred.await(finish));
    return response(index);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const parent = yield* host.session.create({
      title: "Lifecycle fixture", agent: Agent.ID.make("ash-nazg"), model, location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: parent.id, text: "parent-in-flight" });
    yield* Deferred.await(waiting).pipe(Effect.timeout("5 seconds"));
    const child = yield* host.session.create({ title: "Native child fixture", parentID: parent.id, agent: Agent.ID.make("rings-worker"), model });
    yield* host.session.prompt({ sessionID: child.id, text: "child-in-flight" });
    yield* host.session.interrupt({ sessionID: parent.id, resume: false });
    yield* host.session.wait({ sessionID: parent.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: parent.id })).outcome, "interrupted");
    yield* Deferred.succeed(finish, undefined);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: parent.id }).pipe(Effect.timeout("5 seconds"));
    const history = JSON.stringify(yield* host.session.context({ sessionID: parent.id }));
    assert.match(history, /subagent/);
    assert.equal((yield* host.session.get({ sessionID: parent.id })).outcome, "interrupted");
    yield* host.session.prompt({ sessionID: child.id, text: "A second bounded assignment." });
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    const childHistory = JSON.stringify(yield* host.session.context({ sessionID: child.id }));
    assert.match(childHistory, /child-in-flight/);
    assert.match(childHistory, /A second bounded assignment/);
    yield* host.session.wait({ sessionID: parent.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: parent.id })).outcome, "interrupted");
  })));
});
