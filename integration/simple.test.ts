import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { Agent } from "@opencode/plugin/effect";
import type { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, model, ownerAgent, response, fixed } from "./fixture.js";
import { roleAgents } from "../src/contracts.js";

const location = (directory: string) => Location.Ref.make({ directory: AbsolutePath.make(directory) });
export const isWorker = (body: unknown) => JSON.stringify(body).includes("Complete the assignment. Discover files");

test("only Ash nazg is human-selectable; hidden internal profiles still resolve by ID", { timeout: 30000 }, async () => {
  const f = await fixture(async () => { throw new Error("Visibility checks must not make model requests"); });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.command({ sessionID: session.id, name: "rings-doctor", text: "" });
    const agents = yield* host.agent.list({ location: location(f.directory) });
    const humanChoices = agents.data.filter((agent: Agent.Info) =>
      (agent.id === "ash-nazg" || agent.id.startsWith("rings-")) && !agent.hidden && agent.mode !== "subagent");
    assert.deepEqual(humanChoices.map((agent: Agent.Info) => agent.id), ["ash-nazg"]);
    for (const id of roleAgents) {
      const agent = yield* host.agent.get({ agentID: Agent.ID.make(id), location: location(f.directory) });
      assert.equal(agent.data.hidden, true);
      assert.equal(agent.data.mode, "subagent");
    }
  })));
});

test("native delegation can launch a hidden Rings worker", { timeout: 30000 }, async () => {
  let requests = 0; let ownerStep = 0;
  const f = await fixture(async (body) => response(++requests,
    !isWorker(body) && ++ownerStep === 1 ? { name: "subagent", arguments: {
      agent: "rings-worker", description: "Hidden worker regression", prompt: "Inspect the assignment without edits.",
    } } : undefined));
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Use the internal worker." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const child = sessions.data.find((session: Session.Info) => session.parentID === owner.id && session.agent === "rings-worker");
    assert.ok(child);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: child.id })).outcome, "succeeded");
  })));
});

test("Ash nazg and Build retain the same native tool catalog", { timeout: 30000 }, async () => {
  const catalogs: string[][] = [];
  let requests = 0;
  const f = await fixture(async (body) => {
    catalogs.push((body.tools ?? []).map((tool: { name: string }) => tool.name).filter((name: string) => !name.startsWith("rings_")).sort());
    return response(++requests);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    for (const agent of ["build", "ash-nazg"]) {
      const session = yield* host.session.create({ agent: Agent.ID.make(agent), model, location: location(f.directory) });
      yield* host.session.prompt({ sessionID: session.id, text: "Inspect your tools." });
      yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    }
    assert.equal(catalogs.length, 2);
    assert.deepEqual(catalogs[1], catalogs[0]);
    assert.ok(catalogs[1]!.includes("subagent"));
    assert.ok(catalogs[1]!.includes("shell"));
    const agents = yield* host.agent.list({ location: location(f.directory) });
    assert.equal(agents.data.find((agent: Agent.Info) => agent.id === "ash-nazg")?.name, "Ash nazg");
  })));
});

test("builder discovers, changes a file outside its working list, tests, and accepts rework", { timeout: 60000 }, async () => {
  let requests = 0; let workerStep = 0; let childID = "";
  const actions: Array<{ name: string; arguments: unknown }> = [
    { name: "rings_delegate", arguments: { task: "Correct invoice and verify it.", files: ["initial-guess.txt"] } },
  ];
  const f = await fixture(async (body) => {
    let call;
    const tools = (body.tools ?? []).map((tool: { name: string }) => tool.name);
    if (isWorker(body)) {
      assert.ok(tools.includes("read") && tools.includes("write") && tools.includes("shell") && tools.includes("subagent"));
      switch (++workerStep) {
        case 1: call = { name: "read", arguments: { path: "invoice.mjs" } }; break;
        case 2: call = { name: "write", arguments: { path: "invoice.mjs", content: fixed } }; break;
        case 3: call = { name: "shell", arguments: { command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap invoice.test.mjs` } }; break;
        case 4: call = { name: "write", arguments: { path: "discovered.txt", content: "New implementation file\n" } }; break;
        case 6: call = { name: "write", arguments: { path: "rework.txt", content: "Retained investigation context\n" } }; break;
      }
    } else call = actions.shift();
    return response(++requests, call);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Fix the invoice. Find all files needed." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const child = sessions.data.find((session: Session.Info) => session.metadata?.ringsAssignment);
    assert.ok(child);
    childID = child.id;
    actions.push({ name: "rings_wait", arguments: { sessionID: childID } });
    yield* host.session.prompt({ sessionID: owner.id, text: "Join your assignment." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("15 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "discovered.txt"), "utf8")), "New implementation file\n");
    const history = JSON.stringify(yield* host.session.context({ sessionID: child.id }));
    assert.match(history, /# pass 1/);
    actions.push({ name: "rings_delegate", arguments: { task: "Add the rework note.", sessionID: childID } });
    yield* host.session.prompt({ sessionID: owner.id, text: "Request rework in the same worker." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    actions.push({ name: "rings_wait", arguments: { sessionID: childID } });
    yield* host.session.prompt({ sessionID: owner.id, text: "Join rework." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "rework.txt"), "utf8")), "Retained investigation context\n");
    const all = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    assert.equal(all.data.filter((session: Session.Info) => session.metadata?.ringsAssignment).length, 1);
  })));
});

test("native edit followed by write in the same session succeeds without false staleness errors", { timeout: 30000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => {
    const index = ++requests;
    return response(index, index === 1
      ? { name: "read", arguments: { path: "invoice.mjs" } }
      : index === 2 ? { name: "edit", arguments: { path: "invoice.mjs", oldString: "- discount", newString: "* (1 - discount)" } }
      : index === 3 ? { name: "write", arguments: { path: "invoice.mjs", content: fixed } } : undefined);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.prompt({ sessionID: owner.id, text: "Read, edit, then rewrite invoice.mjs." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    assert.doesNotMatch(JSON.stringify(yield* host.session.context({ sessionID: owner.id })), /changed since your read/);
  })));
});
