import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, Schema, type Scope } from "effect";
import { Agent, Plugin } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Session } from "@opencode/schema/session";
import { fixture, roleModel, response } from "./fixture.js";

test("native contract: same-session round trip and direct native child dispatch", { timeout: 30000 }, async () => {
  const done = Deferred.makeUnsafe<void>();
  let rootID!: Session.ID; let rootTurns = 0; let ownerTurns = 0; let workerTurns = 0;
  const observed: string[] = [];
  const bridge = Plugin.define({ id: "rings-native-contract", effect: (ctx) => Effect.gen(function* () {
    yield* ctx.tool.transform((ed) => {
      ed.add({ name: "contract_dispatch", description: "Use the native dispatcher.", input: Schema.Struct({ agent: Schema.String, prompt: Schema.String }),
        execute: (input, context) => Effect.gen(function* () {
          const native = (yield* ctx.tool.list()).find(t => t.id === "subagent");
          assert.ok(native);
          return yield* native.execute({ ...input, description: "Native contract" }, context);
        }) });
      ed.add({ name: "contract_message", description: "Send an attributed internal message.", input: Schema.Struct({ text: Schema.String }),
        execute: (input, context) => Effect.gen(function* () {
          const session = yield* ctx.session.get({ sessionID: context.sessionID });
          assert.equal(session.agent, "rings-owner");
          yield* ctx.session.synthetic({ sessionID: rootID, text: `[internal from ${session.id}] ${input.text}`, delivery: "queue" });
          return { content: "Delivered" };
        }).pipe(Effect.orDie) });
    });
  }).pipe(Effect.orDie) });
  const f = await fixture(async body => {
    const id = body.model; observed.push(id);
    if (id === "ash-nazg") {
      if (++rootTurns === 1) return response(observed.length, { name: "contract_dispatch", arguments: { agent: "rings-owner", prompt: "Coordinate and ask the existing Ash-nazg." } });
      if (JSON.stringify(body).includes("[internal from")) Effect.runSync(Deferred.succeed(done, undefined));
      return response(observed.length, { text: "The same Ash-nazg received the internal question." });
    }
    if (id === "rings-owner") {
      if (++ownerTurns === 1) return response(observed.length, { name: "contract_dispatch", arguments: { agent: "rings-worker", prompt: "Investigate the native contract." } });
      if (ownerTurns === 2) return response(observed.length, { name: "contract_message", arguments: { text: "Question for the existing identity." } });
      return response(observed.length);
    }
    workerTurns++; return response(observed.length);
  }, { plugins: [bridge], subagentDepth: 3 });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: Agent.ID.make("ash-nazg"), model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    rootID = root.id;
    yield* host.session.prompt({ sessionID: root.id, text: "Prove the native contract." });
    yield* Deferred.await(done).pipe(Effect.timeout("15 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    for (const session of sessions) yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(sessions.filter(s => s.agent === "ash-nazg").length, 1);
    const owner = sessions.find(s => s.agent === "rings-owner")!;
    const worker = sessions.find(s => s.agent === "rings-worker")!;
    assert.equal(owner.parentID, root.id); assert.equal(worker.parentID, owner.id);
    assert.ok(workerTurns > 0);
    assert.match(JSON.stringify(yield* host.session.context({ sessionID: root.id })), /\[internal from/);
    console.log(JSON.stringify({ contract: "same-identity-direct-dispatch", root: root.id, coordinator: owner.id, worker: worker.id, requests: observed.length }));
  })));
});
