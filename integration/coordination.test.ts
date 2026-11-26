import test from "node:test";
import assert from "node:assert/strict";
import { Effect, type Scope } from "effect";
import { Agent } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, model, ownerAgent, response, fixed } from "./fixture.js";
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
    await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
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
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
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
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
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
