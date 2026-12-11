import test from "node:test";
import assert from "node:assert/strict";
import { Effect, type Scope } from "effect";
import { join } from "node:path";
import { Agent } from "@opencode/plugin/effect";
import { AbsolutePath } from "@opencode/schema/schema";
import { Location } from "@opencode/schema/location";
import { fixture, ownerAgent, response, roleModel } from "./fixture.js";
import { Store } from "../src/store.js";

test("native storage block denies managed execution but leaves unrelated work and zero-model diagnostics available", { timeout: 20000 }, async () => {
  let available = 100 * 1024 ** 2; let requests = 0; let attempted = false;
  const f = await fixture(async body => {
    const n = ++requests;
    if (body.model === "ash-nazg" && !attempted) {
      attempted = true;
      return response(n, { name: "rings_start", arguments: { interpretation: "Resource fencing fixture", constraints: "No external inference or edits", acceptance: "Native managed fence and unrelated continuity" } });
    }
    return response(n);
  }, {
    permissions: [{ action: "subagent", resource: "rings-game-master", effect: "deny" }],
    storageBudget: { freeBytes: 1024 ** 2, available: () => available },
  });
  const store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const location = Location.Ref.make({ directory: AbsolutePath.make(f.directory) });
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location });
    yield* host.session.prompt({ sessionID: root.id, text: "Start the private resource fixture." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const before = store.list()[0]!;
    const n = requests;
    available = 0;
    yield* host.session.prompt({ sessionID: root.id, text: "This input cannot authorize managed work while resource-blocked." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"), Effect.exit);
    assert.equal(requests, n, "no managed provider request may cross the resource fence");
    assert.equal(store.get(before.id)!.state, "active", "resource failure is not a fabricated durable Stop");
    yield* host.session.command({ sessionID: root.id, name: "rings-doctor", text: "" });
    const inbox = yield* host.session.inbox.list({ sessionID: root.id });
    assert.match(JSON.stringify(inbox), /resource-blocked/);
    assert.match(JSON.stringify(inbox), /minimum free disk reserve/);
    const other = yield* host.session.create({ agent: Agent.ID.make("build"), model: roleModel("build"), location });
    yield* host.session.prompt({ sessionID: other.id, text: "Unrelated work remains available." });
    yield* host.session.wait({ sessionID: other.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(requests, n + 1);
    const denied = yield* host.session.command({ sessionID: root.id, name: "rings-resource-clear", text: "" }).pipe(Effect.exit);
    assert.equal(denied._tag, "Failure");
    available = 100 * 1024 ** 2;
    const stillDenied = yield* host.session.command({ sessionID: root.id, name: "rings-resource-clear", text: "" }).pipe(Effect.exit);
    assert.equal(stillDenied._tag, "Failure", "healthy space alone cannot reactivate commitments with missed native inputs");
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    assert.equal(store.get(before.id)!.state, "stopped");
    yield* host.session.command({ sessionID: root.id, name: "rings-resource-clear", text: "" });
    assert.equal(store.get(before.id)!.state, "stopped");
    assert.equal(Object.keys(store.get(before.id)!.dispatches).length, 1);
    assert.equal(requests, n + 1, "resource clear performs no inference or native admission");
    console.log(JSON.stringify({ contract: "native-resource-block", managedRequestsAfterBlock: 0, unrelatedRequests: 1, stateAfterClear: "stopped", replayedAdmissions: 0 }));
  }))); } finally { store.close(); }
});
