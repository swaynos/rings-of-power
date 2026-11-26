import test from "node:test";
import assert from "node:assert/strict";
import { Effect, type Scope } from "effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, model, ownerAgent, response, fixed } from "./fixture.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Session } from "@opencode/schema/session";

test("plain-language goals and revised plans remain in one controller across reload", { timeout: 30000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => response(++requests, requests === 1
    ? { name: "rings_plan", arguments: { plan: "Investigate, then change the files required." } } : undefined));
  let id: Parameters<typeof import("@opencode/schema/session").ID.make>[0] = "";
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    id = owner.id;
    yield* host.session.command({ sessionID: owner.id, name: "rings-goal", text: "Correct the invoice calculation." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.command({ sessionID: owner.id, name: "rings-goal", text: "Also improve the relevant checks." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const entries = yield* host.session.instructions.entry.list({ sessionID: owner.id });
    assert.match(JSON.stringify(entries), /Also improve/);
    assert.match(JSON.stringify(entries), /Investigate, then change/);
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    assert.equal(sessions.data.length, 1);
  })));
  const before = requests;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const { Session } = yield* Effect.promise(() => import("@opencode/schema/session"));
    const entries = yield* host.session.instructions.entry.list({ sessionID: Session.ID.make(id) });
    assert.match(JSON.stringify(entries), /Also improve/);
    assert.equal(requests, before, "Reload must not replay prompts");
  })));
});

for (const role of ["rings-owner", "rings-nenya", "rings-wizard"]) {
  test(`${role} retains native capabilities; advisory notes never block work`, { timeout: 30000 }, async () => {
    let requests = 0;
    const f = await fixture(async (body) => {
      const tools = (body.tools ?? []).map((tool: { name: string }) => tool.name);
      assert.ok(tools.includes("shell") && tools.includes("read") && tools.includes("write") && tools.includes("subagent"));
      return response(++requests, requests === 1
        ? { name: "rings_plan", arguments: { note: "The current formula subtracts a fraction instead of applying a rate." } }
        : requests === 2 ? { name: "write", arguments: { path: "invoice.mjs", content: fixed } } : undefined);
    });
    await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const { Agent } = yield* Effect.promise(() => import("@opencode/plugin/effect"));
      const owner = yield* host.session.create({ agent: Agent.ID.make(role), model,
        location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.prompt({ sessionID: owner.id, text: "Investigate and correct the issue." });
      yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
      const history = JSON.stringify(yield* host.session.context({ sessionID: owner.id }));
      assert.doesNotMatch(history, /unresolved hold|Tool outside coordination role/);
    })));
  });
}

test("three reviewer identities persist per controller; Wizard investigations start fresh", { timeout: 30000 }, async () => {
  let requests = 0;
  const actions: Array<{ name: string; arguments: unknown }> = [
    { name: "rings_review", arguments: { task: "Check essential value.", perspective: "nenya" } },
    { name: "rings_review", arguments: { task: "Check assumptions.", perspective: "vilya" } },
    { name: "rings_review", arguments: { task: "Check cohesion.", perspective: "narya" } },
  ];
  const f = await fixture(async (body) => {
    const owner = JSON.stringify(body).includes("You are Ash nazg.");
    const call = owner ? actions.shift() : undefined;
    return response(++requests, call);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Use three independent perspectives." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    let sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const reviewers = sessions.filter((session) => ["rings-nenya", "rings-vilya", "rings-narya"].includes(session.agent ?? ""));
    assert.equal(reviewers.length, 3);
    for (const reviewer of reviewers) yield* host.session.wait({ sessionID: reviewer.id }).pipe(Effect.timeout("5 seconds"));
    actions.push({ name: "rings_review", arguments: { task: "Review the revised proposal.", perspective: "nenya" } });
    yield* host.session.prompt({ sessionID: owner.id, text: "Revise the Nenya investigation." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    assert.equal(sessions.filter((session) => session.agent === "rings-nenya").length, 1);
    const nenya = reviewers.find((session) => session.agent === "rings-nenya")!;
    yield* host.session.wait({ sessionID: nenya.id }).pipe(Effect.timeout("5 seconds"));
    const history = yield* host.session.context({ sessionID: nenya.id });
    assert.equal(history.filter((message: { type: string }) => message.type === "user").length, 2);
    actions.push(
      { name: "rings_resolve", arguments: { task: "Investigate one disputed assumption." } },
      { name: "rings_resolve", arguments: { task: "Investigate another disputed assumption." } },
    );
    yield* host.session.prompt({ sessionID: owner.id, text: "Investigate two independent disputes." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const wizards = sessions.filter((session) => session.agent === "rings-wizard");
    assert.equal(wizards.length, 2);
    for (const wizard of wizards) yield* host.session.wait({ sessionID: wizard.id }).pipe(Effect.timeout("5 seconds"));
  })));
});
