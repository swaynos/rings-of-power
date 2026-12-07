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
import { roleAgents } from "../src/plugin.js";

const location = (directory: string) => Location.Ref.make({ directory: AbsolutePath.make(directory) });
export const isWorker = (body: unknown) => JSON.stringify(body).includes("Complete the assignment. Discover files");

test("only Ash nazg is human-selectable; hidden internal profiles still resolve by ID", { timeout: 30000 }, async () => {
  const names: Record<string, string> = {
    "ash-nazg": "Ash nazg - coordinator",
    "rings-worker": "Nine - worker",
    "rings-owner": "Seven - owner",
    "rings-nenya": "Nenya - value",
    "rings-vilya": "Vilya - reasoning",
    "rings-narya": "Narya - cohesion",
    "rings-wizard": "Wizard - tie-breaker",
  };
  const inherited = ["rings-nenya", "rings-vilya", "rings-narya"];
  const f = await fixture(async () => { throw new Error("Visibility checks must not make model requests"); }, { inheritModels: inherited });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({ agent: ownerAgent, model, location: location(f.directory) });
    yield* host.session.command({ sessionID: session.id, name: "rings-doctor", text: "" });
    yield* host.experimental.session.wait({ sessionID: session.id });
    const inbox = yield* host.session.inbox.list({ sessionID: session.id });
    const doctorText = JSON.stringify(inbox);
    assert.ok(doctorText.includes("## Rings Doctor: OK"), `Expected OK doctor report, got: ${doctorText}`);
    assert.ok(doctorText.includes("### Profiles (7/7)"), `Expected 7/7 profiles, got: ${doctorText}`);
    assert.ok(doctorText.includes("`subagent` ok"), `Expected subagent tool ok, got: ${doctorText}`);
    assert.ok(doctorText.includes("`tools.rings.review` ok"), `Expected review tool ok, got: ${doctorText}`);
    assert.ok(doctorText.includes("Catalog additions"));
    assert.ok(doctorText.includes("Agent default model"));
    assert.ok(doctorText.includes("configuration check only"));
    for (const [id, name] of Object.entries(names)) {
      assert.ok(doctorText.includes(`\`${id}\` (${name})`), `Expected profile line for ${id}`);
    }
    assert.ok(doctorText.includes("`rings-nenya` (Nenya - value): subagent, hidden, model inherit"));
    const agents = yield* host.agent.list({ location: location(f.directory) });
    const humanChoices = agents.data.filter((agent: Agent.Info) =>
      (agent.id === "ash-nazg" || agent.id.startsWith("rings-")) && !agent.hidden && agent.mode !== "subagent");
    assert.deepEqual(humanChoices.map((agent: Agent.Info) => agent.id), ["ash-nazg"]);
    assert.deepEqual(agents.data.filter((agent: Agent.Info) => agent.id === "ash-nazg" || agent.id.startsWith("rings-"))
      .map((agent: Agent.Info) => agent.id).sort(), Object.keys(names).sort());
    for (const [id, name] of Object.entries(names)) {
      const profile = yield* host.agent.get({ agentID: Agent.ID.make(id), location: location(f.directory) });
      assert.equal(profile.data.name, name, id);
      if (inherited.includes(id)) assert.equal(profile.data.model, undefined, id);
      else assert.deepEqual(profile.data.model, { providerID: "fixture", id }, id);
    }
    for (const id of roleAgents) {
      const agent = yield* host.agent.get({ agentID: Agent.ID.make(id), location: location(f.directory) });
      assert.equal(agent.data.hidden, true);
      assert.equal(agent.data.mode, "subagent");
    }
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
    assert.equal(agents.data.find((agent: Agent.Info) => agent.id === "ash-nazg")?.name, "Ash nazg - coordinator");
  })));
});

test("completion guidance reaches the intended roles through native model context, not Build or advisors", { timeout: 30000 }, async () => {
  const contexts: string[] = [];
  const f = await fixture(async (body) => {
    contexts.push(JSON.stringify(body));
    return response(contexts.length);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    for (const agent of ["build", "ash-nazg", ...roleAgents]) {
      const session = yield* host.session.create({ agent: Agent.ID.make(agent), model, location: location(f.directory) });
      yield* host.session.prompt({ sessionID: session.id, text: "Report what you can establish about the assignment." });
      yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(contexts.length, 1, `${agent} must produce one scripted model request`);
      const context = contexts.pop()!;
      const receivesGuidance = ["ash-nazg", "rings-worker", "rings-owner"].includes(agent);
      assert.equal(context.includes("Could this check pass while the required behavior still fails?"), receivesGuidance, agent);
      if (!receivesGuidance) continue;
      assert.match(context, /Distinguish a failed check from missing evidence/);
      assert.match(context, /Use relevant existing evidence for the current integrated code/);
      assert.match(context, /Do not repeat a sufficient check merely because another agent ran it/);
      assert.match(context, /cites the exact command, pass-fail result, and exercised behavior/);
      assert.match(context, /Do not expand the user's requirements or permissions/);
      if (agent === "ash-nazg") assert.match(context, /including when you work without subagents/);
      if (agent === "rings-worker") {
        assert.match(context, /Report each check command, its pass-fail result, what each check exercised/);
      }
      if (agent === "rings-owner") assert.match(context, /Compare worker evidence with the assigned outcome/);
    }
  })));
});

test("builder spawned via native subagent discovers files, runs checks, and accepts plain-text rework", { timeout: 60000 }, async () => {
  let requests = 0; let workerStep = 0;
  const actions: Array<{ name: string; arguments: unknown }> = [
    { name: "subagent", arguments: {
      agent: "rings-worker", description: "Fix invoice", prompt: "Correct invoice and verify it.",
    } },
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
    const child = sessions.data.find((session: Session.Info) => session.parentID === owner.id && session.agent === "rings-worker");
    assert.ok(child);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("15 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "discovered.txt"), "utf8")), "New implementation file\n");
    const history = JSON.stringify(yield* host.session.context({ sessionID: child.id }));
    assert.match(history, /# pass 1/);
    assert.doesNotMatch(history, /\{"task":/);
    actions.push({ name: "subagent", arguments: {
      agent: "rings-worker", description: "Rework note", prompt: "Add the rework note.", sessionID: child.id,
    } });
    yield* host.session.prompt({ sessionID: owner.id, text: "Request rework in the same worker." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "rework.txt"), "utf8")), "Retained investigation context\n");
    const all = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    assert.equal(all.data.filter((session: Session.Info) => session.agent === "rings-worker").length, 1);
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
