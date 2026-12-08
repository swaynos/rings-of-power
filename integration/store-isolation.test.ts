import test from "node:test";
import assert from "node:assert/strict";
import { access, chmod, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { Agent } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, ownerAgent, roleModel, response } from "./fixture.js";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";

for (const indexed of [false, true]) {
  test(`${indexed ? "indexed" : "unindexed"} corrupt Rings record does not break an unrelated native session`, { timeout: 30000 }, async () => {
    let calls = 0;
    let directory = "";
    const f = await fixture(async body => {
      assert.equal(body.model, "build", "A corrupt Rings target must not reach the model provider");
      return ++calls === 1 ? response(calls, { name: "read", arguments: { path: join(directory, "user-notes.txt") } }) : response(calls, { text: "Unrelated native session and tool remain usable." });
    });
    directory = f.directory;
    const store = new Store(join(f.root, "council.sqlite"));
    try {
      if (!indexed) store.db.prepare("INSERT INTO workflows VALUES (?,?)").run("corrupt-unrelated", "not-json");
      await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
        const host = yield* f.host;
        if (indexed) {
          const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(directory) }) });
          const w = new Engine(store).start(root.id, directory, { source: "human", text: "Historical check", interpretation: "Check", constraints: "No edit", acceptance: "Verified" }, "seed-index");
          store.db.prepare("UPDATE workflows SET body=? WHERE id=?").run("not-json", w.id);
          yield* host.session.prompt({ sessionID: root.id, text: "A corrupt current Rings record must fail closed." });
          yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
          const failed = yield* host.session.get({ sessionID: root.id });
          assert.equal(failed.outcome, "failed"); assert.equal(calls, 0);
        }
        const unrelated = yield* host.session.create({ agent: Agent.ID.make("build"), model: roleModel("build"), location: Location.Ref.make({ directory: AbsolutePath.make(directory) }), permissions: [{ action: "*", resource: "*", effect: "allow" }] });
        yield* host.session.prompt({ sessionID: unrelated.id, text: "Read user-notes.txt without starting Rings." });
        yield* host.session.wait({ sessionID: unrelated.id }).pipe(Effect.timeout("8 seconds"));
        const done = yield* host.session.get({ sessionID: unrelated.id });
        assert.equal(done.outcome, "succeeded"); assert.equal(calls, 2);
        const history = JSON.stringify(yield* host.session.context({ sessionID: unrelated.id }));
        assert.ok(history.includes("Keep this user work."));
      })));
    } finally { store.close(); }
  });
}

test("unreadable store initialization isolates non-Rings sessions and fails Rings closed without changing the file", { timeout: 30000 }, async () => {
  let calls = 0; let directory = "";
  const f = await fixture(async body => {
    assert.equal(body.model, "build", "Unavailable Rings must fail before a model step");
    return ++calls === 1 ? response(calls, { name: "read", arguments: { path: join(directory, "user-notes.txt") } }) : response(calls, { text: "Unrelated work remains available." });
  });
  directory = f.directory;
  const path = join(f.root, "council.sqlite");
  const contents = "This unrelated file is not a SQLite database.\n";
  await writeFile(path, contents); await chmod(path, 0o640);
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const unrelated = yield* host.session.create({ agent: Agent.ID.make("build"), model: roleModel("build"), location: Location.Ref.make({ directory: AbsolutePath.make(directory) }), permissions: [{ action: "*", resource: "*", effect: "allow" }] });
    yield* host.session.prompt({ sessionID: unrelated.id, text: "Read the local user notes, not Rings state." });
    yield* host.session.wait({ sessionID: unrelated.id }).pipe(Effect.timeout("8 seconds"));
    const done = yield* host.session.get({ sessionID: unrelated.id });
    assert.equal(done.outcome, "succeeded"); assert.equal(calls, 2);
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Start Rings with its unavailable store." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const failed = yield* host.session.get({ sessionID: root.id });
    assert.equal(failed.outcome, "failed"); assert.equal(calls, 2);
  })));
  assert.equal((await stat(path)).mode & 0o777, 0o640);
  assert.equal(await import("node:fs/promises").then(fs => fs.readFile(path, "utf8")), contents);
});


test("mid-turn Rings store corruption cannot release a native write", { timeout: 30000 }, async () => {
  let calls = 0; let store!: Store; let workflow = ""; let directory = "";
  const f = await fixture(async body => {
    assert.equal(body.model, "ash-nazg"); calls++;
    store.db.prepare("UPDATE workflows SET body=? WHERE id=?").run("not-json", workflow);
    return response(calls, { name: "write", arguments: { path: join(directory, "corruption-bypass.txt"), content: "This must not be written." } });
  });
  directory = f.directory; store = new Store(join(f.root, "council.sqlite"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(directory) }), permissions: [{ action: "*", resource: "*", effect: "allow" }] });
      workflow = new Engine(store).start(root.id, directory, { source: "human", text: "Check fail-closed admission", interpretation: "Bounded fixture", constraints: "No released write", acceptance: "No write after state failure" }, "seed-known-root").id;
      yield* host.session.prompt({ sessionID: root.id, text: "The provider will attempt a write after the state read fails." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      const failed = yield* host.session.get({ sessionID: root.id });
      assert.equal(failed.outcome, "failed"); assert.equal(calls, 1);
      yield* Effect.promise(() => assert.rejects(access(join(directory, "corruption-bypass.txt"))));
    })));
  } finally { store.close(); }
});
