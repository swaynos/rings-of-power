import test from "node:test";
import assert from "node:assert/strict";
import { Deferred, Effect, type Scope } from "effect";
import { Agent, Plugin } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import type { Session } from "@opencode/schema/session";
import { fixture, model, response, roleModel } from "./fixture.js";
import { delegationRoles } from "../src/plugin.js";

function descriptionOf(body: any): string {
  return body.tools?.find((tool: { name: string }) => tool.name === "subagent")?.description ?? "";
}

test("Ash nazg advertises hidden Rings delegation roles in the provider request", { timeout: 30000 }, async () => {
  let description = "";
  const f = await fixture(async (body) => {
    description = descriptionOf(body);
    return response(1);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({
      agent: Agent.ID.make("ash-nazg"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: session.id, text: "Inspect your delegation choices." });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    const agents = yield* host.agent.list({ location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    for (const id of ["rings-worker", "rings-owner", "rings-wizard"]) {
      assert.equal(agents.data.find((agent: Agent.Info) => agent.id === id)?.hidden, true);
      assert.match(description, new RegExp(`^- ${id}:`, "m"));
    }
    assert.match(description, /- general:/);
    assert.doesNotMatch(description, /- rings-(nenya|vilya|narya):/);
  })));
});

test("catalogs are caller-scoped, refreshed, and isolated across concurrent requests", { timeout: 30000 }, async () => {
  const descriptions = new Map<string, string>();
  let custom = "Configured worker purpose";
  const f = await fixture(async (body) => {
    descriptions.set(body.model, descriptionOf(body));
    return response(descriptions.size);
  }, { plugins: [Plugin.define({
    id: "test-custom-description",
    effect: (ctx) => ctx.agent.transform((editor) => {
      editor.update("rings-worker", (agent) => { agent.description = custom; });
    }),
  })] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const sessions: Session.Info[] = [];
    for (const id of ["ash-nazg", "rings-owner", "rings-worker", "build", "general", "rings-vilya"]) {
      sessions.push(yield* host.session.create({
        agent: Agent.ID.make(id), model: roleModel(id),
        location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
      }));
    }
    for (const session of sessions) yield* host.session.prompt({ sessionID: session.id, text: "Inspect choices." });
    for (const session of sessions) yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    for (const session of sessions) {
      const description = descriptions.get(session.agent!)!;
      for (const id of ["rings-worker", "rings-owner", "rings-wizard"]) {
        assert.equal(description.includes(`- ${id}:`), delegationRoles(session.agent!).includes(id), `${session.agent}: ${id}`);
      }
    }
    assert.match(descriptions.get("ash-nazg")!, /Configured worker purpose/);
    custom = "Changed worker purpose";
    yield* host.location.reload({ location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const coordinator = sessions[0]!;
    yield* host.session.prompt({ sessionID: coordinator.id, text: "Inspect choices again." });
    yield* host.session.wait({ sessionID: coordinator.id }).pipe(Effect.timeout("5 seconds"));
    const updated = descriptions.get("ash-nazg")!;
    assert.match(updated, /Changed worker purpose/);
    assert.doesNotMatch(updated, /Configured worker purpose/);
    assert.equal(updated.split("- rings-worker:").length - 1, 1);
  })));
});

test("catalog hooks cover generate and compaction, and the post-compaction provider request", { timeout: 30000 }, async () => {
  const hooks: string[] = [];
  const requests: string[] = [];
  const f = await fixture(async (body) => {
    requests.push(descriptionOf(body));
    return response(requests.length, { text: "A concise completed summary." });
  }, { plugins: [Plugin.define({
    id: "test-catalog-hook-observer",
    effect: (ctx) => Effect.gen(function*() {
      for (const name of ["context", "compaction", "generate"] as const) {
        yield* ctx.session.hook(name, (event) => Effect.sync(() => {
          if (event.agent !== "ash-nazg") return;
          assert.match(event.tools.subagent?.description ?? "", /- rings-worker:/);
          hooks.push(name);
        }));
      }
    }),
  })] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({
      agent: Agent.ID.make("ash-nazg"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: session.id, text: "Initial turn." });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.generate({ sessionID: session.id, prompt: "Summarize choices." });
    yield* host.session.compact({ sessionID: session.id });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.prompt({ sessionID: session.id, text: "Continue after compaction." });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    for (const name of ["context", "compaction", "generate"]) assert.ok(hooks.includes(name), name);
    // Auxiliary requests may intentionally omit tools after their hooks.
    // The primary provider requests must retain the catalog before and after.
    assert.match(requests[0]!, /- rings-worker:/);
    assert.match(requests.at(-1)!, /- rings-worker:/);
  })));
});

test("catalog-selected owner and nested worker use configured models without overrides", { timeout: 30000 }, async () => {
  const workerRan = Deferred.makeUnsafe<void>();
  const launched = new Set<string>();
  const f = await fixture(async (body) => {
    const actor = body.model as string;
    const description = descriptionOf(body);
    if (!launched.has(actor) && (actor === "ash-nazg" || actor === "rings-owner")) {
      launched.add(actor);
      const target = actor === "ash-nazg" ? "rings-owner" : "rings-worker";
      assert.match(description, new RegExp(`- ${target}:`));
      return response(launched.size, { name: "subagent", arguments: {
        agent: target, description: "Configured role model", prompt: "Report a bounded result. Do not edit.",
      } });
    }
    if (actor === "rings-worker") Effect.runSync(Deferred.succeed(workerRan, undefined));
    return response(10, { text: "Bounded result verified." });
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({
      agent: Agent.ID.make("ash-nazg"), model: roleModel("ash-nazg"),
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: session.id, text: "Delegate an outcome and its bounded assignment." });
    yield* Deferred.await(workerRan).pipe(Effect.timeout("5 seconds"));
    const all = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    for (const entry of all.data) yield* host.session.wait({ sessionID: entry.id }).pipe(Effect.timeout("5 seconds"));
    const owner = all.data.find((entry: Session.Info) => entry.parentID === session.id && entry.agent === "rings-owner")!;
    const worker = all.data.find((entry: Session.Info) => entry.parentID === owner.id && entry.agent === "rings-worker")!;
    assert.deepEqual(owner.model, { ...roleModel("rings-owner"), variant: "default" });
    assert.deepEqual(worker.model, { ...roleModel("rings-worker"), variant: "default" });
    yield* host.session.prompt({ sessionID: worker.id, text: "Recheck the same bounded assignment." });
    yield* host.session.wait({ sessionID: worker.id }).pipe(Effect.timeout("5 seconds"));
    assert.deepEqual((yield* host.session.get({ sessionID: worker.id })).model, worker.model);
  })));
});

test("advertising a role does not bypass native denial or request approval during rendering", { timeout: 30000 }, async () => {
  let requests = 0;
  const f = await fixture(async (body) => {
    assert.match(descriptionOf(body), /- rings-worker:/);
    return ++requests === 1 ? response(requests, { name: "subagent", arguments: {
      agent: "rings-worker", description: "Denied assignment", prompt: "Do not edit.",
    } }) : response(requests);
  }, { permissions: [{ action: "subagent", resource: "rings-worker", effect: "deny" }] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({
      agent: Agent.ID.make("ash-nazg"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: session.id, text: "Inspect and try the role." });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    const all = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    assert.equal(all.data.filter((entry: Session.Info) => entry.parentID === session.id).length, 0);
    assert.match(JSON.stringify(yield* host.session.context({ sessionID: session.id })), /Permission denied: subagent|Subagent denied/);
    assert.deepEqual(yield* host.permission.list({ sessionID: session.id }), []);
  })));
});

test("advertised owners cannot bypass the configured native nesting limit", { timeout: 30000 }, async () => {
  const ownerRan = Deferred.makeUnsafe<void>();
  const launched = new Set<string>();
  const f = await fixture(async (body) => {
    const actor = body.model as string;
    if (actor === "rings-owner") Effect.runSync(Deferred.succeed(ownerRan, undefined));
    if (!launched.has(actor)) {
      launched.add(actor);
      const target = actor === "ash-nazg" ? "rings-owner" : "rings-worker";
      assert.match(descriptionOf(body), new RegExp(`- ${target}:`));
      return response(launched.size, { name: "subagent", arguments: {
        agent: target, description: "Depth-controlled assignment", prompt: "Do not edit.",
      } });
    }
    return response(10);
  }, { subagentDepth: 1 });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const session = yield* host.session.create({
      agent: Agent.ID.make("ash-nazg"), model: roleModel("ash-nazg"),
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.prompt({ sessionID: session.id, text: "Try nested delegation." });
    yield* Deferred.await(ownerRan).pipe(Effect.timeout("5 seconds"));
    const all = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const owner = all.data.find((entry: Session.Info) => entry.agent === "rings-owner")!;
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    assert.match(JSON.stringify(yield* host.session.context({ sessionID: owner.id })), /depth limit reached/);
    assert.equal((yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data
      .filter((entry: Session.Info) => entry.agent === "rings-worker").length, 0);
  })));
});
