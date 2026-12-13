import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { access, readFile } from "node:fs/promises";
import { Cause, Deferred, Effect, Exit, Schema, Stream, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, roleModel, ownerAgent, response } from "./fixture.js";
import { Store } from "../src/store.js";
import { Session } from "@opencode/schema/session";

for (const decision of ["deny", "once", "reject"] as const) {
  test(`current dispatch honors native subagent permission: ${decision}`, { timeout: 30000 }, async () => {
    let count = 0; let started = false; const requests: string[] = []; const ready = Deferred.makeUnsafe<void>();
    let nativeFailure: unknown;
    const denialProbe = Plugin.define({ id: `admission-denial-class-${decision}`, effect: ctx => ctx.tool.transform(editor => editor.update("subagent", native => {
      const execute = native.execute;
      native.execute = (input, context) => execute(input, context).pipe(Effect.tapCause(cause => Effect.sync(() => { nativeFailure = Cause.squash(cause); })));
    })) });
    const f = await fixture(async body => {
      requests.push(body.model);
      if (body.model === "ash-nazg" && !started) { started = true; return response(++count, { name: "rings_start", arguments: { interpretation: "Investigate", constraints: "Read only", acceptance: "Report evidence" } }); }
      return response(++count);
    }, { plugins: [denialProbe], permissions: [{ action: "subagent", resource: "rings-game-master", effect: decision === "deny" ? "deny" : "ask" }] });
    const store = new Store(join(f.root, "council.sqlite"));
    try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host; let approvals = 0;
      yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
        if (event.type === "server.connected") yield* Deferred.succeed(ready, undefined);
        if (event.type === "permission.asked") { approvals++; yield* host.permission.reply({ sessionID: event.data.sessionID, requestID: event.data.id, decision }); }
      })), Effect.forkScoped);
      yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.prompt({ sessionID: root.id, text: "Run the bounded investigation." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("10 seconds"));
      const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
      for (const s of sessions) yield* host.session.wait({ sessionID: s.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(sessions.filter(s => s.agent === "rings-game-master").length, decision === "once" ? 1 : 0);
      assert.equal(approvals, decision === "deny" ? 0 : 1);
      assert.equal(requests.includes("rings-game-master"), decision === "once");
      if (decision !== "once") {
        const d = Object.values(store.list()[0]!.dispatches)[0]!;
        console.log(JSON.stringify({ contract: "native-rejected-dispatch", decision, dispatch: d, nativeFailure }));
        assert.match(JSON.stringify(nativeFailure), decision === "deny" ? /"error":\{"_tag":"Permission.BlockedError"/ : /"_tag":"Permission.DeclinedError"/);
        assert.equal(d.state, "failed");
      }
      console.log(JSON.stringify({ contract: "native-permission", decision, approvals, sessions: sessions.length }));
    }))); } finally { store.close(); }
  });
}

for (const idle of [true, false]) {
  test(`${idle ? "idle command Stop" : "native Stop"} fences the council and interrupts its worker`, { timeout: 30000 }, async () => {
    const active = Deferred.makeUnsafe<void>(); const rootBusy = Deferred.makeUnsafe<void>(); let count = 0; let started = false;
    let store!: Store;
    const f = await fixture(async (body, request) => {
      const w = store?.list()[0]; const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
      if (body.model === "ash-nazg" && !started) { started = true; return call("rings_start", { interpretation: "Long investigation", constraints: "No edit", acceptance: "Report" }); }
      if (body.model === "rings-game-master") {
        if (!Object.keys(w!.reviews).length) return call("rings_plan", { milestone: "plan", artifact: "bounded-plan", question: "Examine a read-only investigation" });
        if (!Object.keys(w!.assignments).length) return call("rings_assign", { role: "worker", objective: "Long investigation", boundaries: "No edit", acceptance: "Report evidence", dependencies: [], writes: [] });
      }
      if (body.model === "rings-worker" || body.model === "ash-nazg" && !idle && w?.state === "active") {
        Effect.runSync(Deferred.succeed(body.model === "rings-worker" ? active : rootBusy, undefined));
        return new Promise<Response>((_, reject) => { if (request.signal.aborted) reject(new Error("Stopped")); else request.signal.addEventListener("abort", () => reject(new Error("Stopped")), { once: true }); });
      }
      return response(++count);
    });
    store = new Store(join(f.root, "council.sqlite"));
    try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.prompt({ sessionID: root.id, text: "Start long work." });
      yield* Deferred.await(active).pipe(Effect.timeout("10 seconds"));
      if (idle) { yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds")); yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" }); }
      else { yield* Deferred.await(rootBusy).pipe(Effect.timeout("5 seconds")); yield* host.session.interrupt({ sessionID: root.id, resume: false }); }
      const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
      for (const s of sessions) yield* host.session.wait({ sessionID: s.id }).pipe(Effect.timeout("5 seconds"));
      const w = store.list()[0]!; assert.equal(w.state, "stopped");
      const worker = sessions.find(s => s.agent === "rings-worker")!; assert.equal((yield* host.session.get({ sessionID: worker.id })).outcome, "interrupted");
      yield* host.session.prompt({ sessionID: root.id, text: "What is the current status? Do not resume." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(store.get(w.id)!.state, "stopped");
      console.log(JSON.stringify({ contract: "workflow-stop", idle, root: root.id, worker: worker.id, state: w.state }));
    }))); } finally { store.close(); }
  });
}

test("native depth limit rejects a Game Master child without bypass", { timeout: 30000 }, async () => {
  let store!: Store; let count = 0; let started = false;
  const f = await fixture(async body => {
    const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) { started = true; return response(++count, { name: "rings_start", arguments: { interpretation: "Bounded work", constraints: "No edit", acceptance: "Report" } }); }
    if (body.model === "rings-game-master" && !Object.keys(w!.reviews).length) return response(++count, { name: "rings_plan", arguments: { milestone: "plan", artifact: "plan", question: "Inspect" } });
    return response(++count);
  }, { subagentDepth: 1 });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Test the configured depth." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    for (const s of sessions) yield* host.session.wait({ sessionID: s.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(sessions.length, 2);
    const w = store.list()[0]!; assert.equal(Object.values(w.reviews).filter(r => r.state === "unavailable").length, 3);
    assert.equal(Object.values(w.dispatches).filter(d => d.actor !== "gm" && d.state === "failed").length, 3);
    assert.ok(Object.values(w.dispatches).filter(d => d.actor !== "gm").every(d => /depth limit/.test(d.error ?? "")));
  }))); } finally { store.close(); }
});

test("read-only native policy explicitly exposes coordination tools without edit or shell", { timeout: 30000 }, async () => {
  const catalogs: string[][] = [];
  const f = await fixture(async body => { catalogs.push((body.tools ?? []).map((t: { name: string }) => t.name)); return response(1); }, { permissions: [
    { action: "*", resource: "*", effect: "deny" },
    ...["read", "subagent", "execute", "rings_*"].map(action => ({ action, resource: "*", effect: "allow" as const })),
  ] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Inspect the read-only catalog." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    console.log("READ_ONLY_CATALOG", JSON.stringify(catalogs[0])); assert.ok(catalogs[0]!.includes("execute")); assert.ok(catalogs[0]!.includes("read"));
    assert.ok(!catalogs[0]!.includes("shell")); assert.ok(!catalogs[0]!.includes("write"));
  })));
});

test("the real Code Mode namespace admits a current workflow under read-only policy", { timeout: 30000 }, async () => {
  let step = 0; let store!: Store;
  const f = await fixture(async body => {
    if (body.model === "ash-nazg" && ++step === 1) return response(step, { name: "execute", arguments: { code: "return await tools.rings.start({interpretation: \"Read-only Code Mode contract\", constraints: \"No edits\", acceptance: \"Registered council\"});" } });
    return response(++step);
  }, { permissions: [{ action: "*", resource: "*", effect: "deny" }, ...["read", "subagent", "execute", "rings_*"].map(action => ({ action, resource: "*", effect: "allow" as const }))] });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Start a current council through Code Mode." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("10 seconds"));
    assert.equal(store.list().length, 1, JSON.stringify(yield* host.session.context({ sessionID: root.id })));
    assert.ok(store.list()[0]!.actors.gm!.sessionID);
  }))); } finally { store.close(); }
});

test("legacy Rings sessions remain readable but cannot resume the retired execution contract", { timeout: 30000 }, async () => {
  let count = 0;
  const f = await fixture(async body => {
    const tools = (body.tools ?? []).map((t: { name: string }) => t.name);
    assert.ok(!tools.includes("subagent") && !tools.includes("write") && !tools.includes("execute"));
    assert.match(JSON.stringify(body), /unsupported legacy Rings session/);
    return response(++count);
  });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), metadata: { ringsControl: { stopped: true } }, location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Read the historical result." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(count, 1);
  })));
});

test("two typed mutations in one Code Mode turn retain distinct operation identities", { timeout: 30000 }, async () => {
  let step = 0; let started = false; let wrote = false; let store!: Store;
  const f = await fixture(async body => {
    if (body.model === "ash-nazg" && !started) { started = true; return response(++step, { name: "rings_start", arguments: { interpretation: "Check operation IDs", constraints: "No edit", acceptance: "Distinct evidence records" } }); }
    if (body.model === "rings-game-master" && !wrote) { wrote = true; return response(++step, { name: "execute", arguments: { code: "const input={artifact:\"source\",identity:\"revision-a\",method:\"inspect\",result:\"pass\",behavior:\"contract\",limits:\"fixture\"}; return [await tools.rings.evidence(input), await tools.rings.evidence({...input,identity:\"revision-b\"})];" } }); }
    return response(++step);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Exercise typed operation IDs." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const gm = Session.ID.make(store.list()[0]!.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    assert.equal(Object.keys(store.list()[0]!.evidence).length, 2);
    assert.deepEqual(Object.values(store.list()[0]!.evidence).map(e => e.identity).sort(), ["revision-a", "revision-b"]);
  }))); } finally { store.close(); }
});


// Deliberately invoke installed native tools with the real worker context. A hidden
// catalog entry alone is not evidence that its permission check rejects execution.
for (const stricter of ["child", "parent-session", "parent-profile", "native-parent-profile", "native-child-profile"] as const) {
  const baseline = stricter.startsWith("native-"); const profileOnly = stricter.endsWith("parent-profile");
  const childDeny = stricter === "child" || stricter === "native-child-profile";
  const expectDenied = stricter === "child" || stricter === "parent-session";
  // Correction to the initial report: role-local parent profile restrictions
  // are NOT delegation caps. Explicit ancestor SESSION rules are caps. Native
  // baselines deliberately do not call rings.start or its permission-copy path.
  test(baseline ? `native baseline without Rings copy: ${stricter}` : profileOnly ? "typed dispatch preserves role-local parent profile delegation" : `typed dispatch preserves the stricter ${stricter} native tool policy`, { timeout: 30000 }, async () => {
    const checked = Deferred.makeUnsafe<void>();
    const attempts: Array<{ tool: string; ok: boolean; detail: string }> = [];
    const turns = new Map<string, number>(); let count = 0; let workerID!: Session.ID; let workerContexts = 0;
    const allow = { action: "*", resource: "*", effect: "allow" as const };
    const denies = ["shell", "edit"].map(action => ({ action, resource: "*", effect: "deny" as const }));
    const probe = Plugin.define({ id: `admission-policy-${stricter}`, effect: ctx => ctx.tool.transform(editor => {
      editor.add({ name: "admission_native_dispatch", description: "Direct installed native baseline without Rings dispatch.", input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
        const native = (yield* ctx.tool.list()).find(t => t.id === "subagent"); assert.ok(native);
        return yield* native.execute({ agent: "rings-worker", description: "Role local baseline", prompt: "Attempt native tools under your own policy" }, context);
      }).pipe(Effect.orDie) });
      editor.add({ name: "admission_attempt", description: "Exercise actual native permission checks.", input: Schema.Struct({}),
        execute: (_, context) => Effect.gen(function* () {
          workerID = context.sessionID;
          const native = yield* ctx.tool.list();
          for (const [tool, input] of [
            ["read", { path: "user-notes.txt" }],
            ["shell", { command: "printf admission-shell > admission-shell.txt", timeout: 1000 }],
            ["write", { path: "admission-edit.txt", content: "Must not be written" }],
          ] as const) {
            const executor = native.find(t => t.id === tool); assert.ok(executor, `installed ${tool} executor`);
            const result = yield* Effect.exit(executor.execute(input, context));
            attempts.push({ tool, ok: Exit.isSuccess(result), detail: Exit.isSuccess(result) ? JSON.stringify(result.value) : JSON.stringify(Cause.squash(result.cause)) });
          }
          yield* Deferred.succeed(checked, undefined);
          return { content: "Native permission attempts recorded" };
        }).pipe(Effect.orDie) });
    }) });
    const f = await fixture(async body => {
      const n = (turns.get(body.model) ?? 0) + 1; turns.set(body.model, n);
      const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
      if (body.model === "ash-nazg" && n === 1 && baseline) return call("admission_native_dispatch", {});
      if (body.model === "ash-nazg" && n === 1) return call("rings_start", { interpretation: "Validate inherited restrictions", constraints: "Native permission-protected probes only; preserve unrelated files", acceptance: "Real denials" });
      if (body.model === "rings-game-master" && n === 1) return call("rings_plan", { milestone: "plan", artifact: "admission-policy", question: "Inspect restrictions" });
      if (body.model === "rings-game-master" && n === 2) return call("rings_assign", { role: "worker", objective: "Attempt denied tools", boundaries: "Native policy protects the declared fixture outputs", acceptance: "Real permission checks", dependencies: [], writes: ["admission-shell.txt", "admission-edit.txt"] });
      if (body.model === "rings-worker" && n === 1) return call("admission_attempt", {});
      return response(++count);
    }, { plugins: [probe, Plugin.define({ id: `admission-child-context-${stricter}`, effect: ctx => ctx.session.hook("context", event => Effect.sync(() => {
      if (event.agent === "rings-worker") workerContexts++;
    })) })], permissions: profileOnly ? denies : [], workerPermissions: childDeny ? [allow, ...denies] : [allow] });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      if (!profileOnly) yield* host.session.update({ sessionID: root.id, permissions: stricter === "parent-session" ? [allow, ...denies] : [allow] });
      yield* host.session.prompt({ sessionID: root.id, text: "Validate real policy inheritance." });
      yield* Deferred.await(checked).pipe(Effect.timeout("15 seconds"));
      yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("5 seconds"));
      const files = yield* Effect.promise(async () => Object.fromEntries(await Promise.all(["admission-shell.txt", "admission-edit.txt"].map(async path => {
        try { return [path, await readFile(join(f.directory, path), "utf8")]; }
        catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return [path, null]; throw error; }
      }))));
      console.log(JSON.stringify({ contract: "stricter-native-policy", stricter, baseline, attempts, files, workerContexts, workerRequests: turns.get("rings-worker") }));
      assert.ok(workerContexts >= 2); assert.equal(workerContexts, turns.get("rings-worker"), "context hook must run on EVERY actual child model request");
      assert.equal(attempts.find(a => a.tool === "read")?.ok, true, JSON.stringify(attempts));
      for (const tool of ["shell", "write"]) {
        const attempt = attempts.find(a => a.tool === tool)!;
        assert.equal(attempt.ok, !expectDenied, `${stricter} effective policy changed: ${JSON.stringify(attempt)}`);
        if (expectDenied) assert.match(attempt.detail, /Permission.BlockedError/, JSON.stringify(attempt));
      }
      if (expectDenied) for (const path of ["admission-shell.txt", "admission-edit.txt"]) yield* Effect.promise(() => assert.rejects(access(join(f.directory, path)), { code: "ENOENT" }));
      else assert.deepEqual(files, { "admission-shell.txt": "admission-shell", "admission-edit.txt": "Must not be written" });
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "user-notes.txt"), "utf8")), "Keep this user work.\n");
    })));
  });
}

test("typed depth three admits GM -> owner -> worker and actual depth four is denied", { timeout: 30000 }, async () => {
  const checked = Deferred.makeUnsafe<void>(); const turns = new Map<string, number>();
  let count = 0; let depthError = ""; let workerID!: Session.ID; let store!: Store;
  const probe = Plugin.define({ id: "admission-depth-four", effect: ctx => ctx.tool.transform(editor => {
    editor.add({ name: "admission_depth", description: "Attempt one level beyond configured depth.", input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
      workerID = context.sessionID;
      const native = (yield* ctx.tool.list()).find(t => t.id === "subagent"); assert.ok(native);
      const result = yield* Effect.exit(native.execute({ agent: "rings-worker", description: "Forbidden depth four", prompt: "Must not start" }, context));
      depthError = Exit.isFailure(result) ? String(Cause.squash(result.cause)) : "unexpected admission";
      yield* Deferred.succeed(checked, undefined); return { content: depthError };
    }).pipe(Effect.orDie) });
  }) });
  const f = await fixture(async body => {
    const n = (turns.get(body.model) ?? 0) + 1; turns.set(body.model, n);
    const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
    const assign = (role: "owner" | "worker") => call("rings_assign", { role, objective: "Validate nested native admission", boundaries: "No edits", acceptance: "Child admitted", dependencies: [], writes: [] });
    if (body.model === "ash-nazg" && n === 1) return call("rings_start", { interpretation: "Depth validation", constraints: "No edits", acceptance: "Three native levels only" });
    if (body.model === "rings-game-master" && n === 1) return call("rings_plan", { milestone: "plan", artifact: "depth-three", question: "Inspect nested dispatch" });
    if (body.model === "rings-game-master" && n === 2) return assign("owner");
    if (body.model === "rings-owner" && n === 1) return assign("worker");
    if (body.model === "rings-worker" && n === 1) return call("admission_depth", {});
    return response(++count);
  }, { plugins: [probe], subagentDepth: 3 });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Validate native depth three." });
    yield* Deferred.await(checked).pipe(Effect.timeout("15 seconds"));
    yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const gm = sessions.find(s => s.agent === "rings-game-master")!;
    const owner = sessions.find(s => s.agent === "rings-owner")!;
    const workers = sessions.filter(s => s.agent === "rings-worker");
    assert.equal(gm.parentID, root.id); assert.equal(owner.parentID, gm.id);
    assert.equal(workers.length, 1); assert.equal(workers[0]!.parentID, owner.id);
    assert.match(depthError, /Subagent depth limit reached \(3\)/);
    const w = store.list()[0]!;
    assert.equal(Object.values(w.dispatches).filter(d => d.sessionID === workerID).length, 1);
    console.log(JSON.stringify({ contract: "typed-native-depth-three", chain: [root.id, gm.id, owner.id, workerID], depthError }));
  }))); } finally { store.close(); }
});

test("installed native progress is awaited before child prompt admission, not child completion", { timeout: 30000 }, async () => {
  const entered = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>(); const childRequest = Deferred.makeUnsafe<void>();
  const childRelease = Deferred.makeUnsafe<void>(); const returned = Deferred.makeUnsafe<void>();
  let childID!: Session.ID; let progressFinished = false; let promptBeforeProgress = false; let count = 0; let dispatched = false;
  const probe = Plugin.define({ id: "admission-progress-order", effect: ctx => Effect.gen(function* () {
    yield* ctx.session.hook("prompt", event => Effect.sync(() => { if (event.sessionID === childID && !progressFinished) promptBeforeProgress = true; }));
    yield* ctx.tool.transform(editor => editor.add({ name: "admission_dispatch", description: "Inspect native dispatch ordering.", input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
      const native = (yield* ctx.tool.list()).find(t => t.id === "subagent"); assert.ok(native);
      const result = yield* native.execute({ agent: "rings-worker", description: "Order contract", prompt: "Wait in fixture model" }, { ...context, progress: update => Effect.gen(function* () {
        if (typeof update.sessionID === "string") { childID = Session.ID.make(update.sessionID); yield* Deferred.succeed(entered, undefined); yield* Deferred.await(release); progressFinished = true; }
        yield* context.progress(update);
      }) });
      yield* Deferred.succeed(returned, undefined); return result;
    }).pipe(Effect.orDie) }));
  }) });
  const f = await fixture(async body => {
    if (body.model === "ash-nazg" && !dispatched) { dispatched = true; return response(++count, { name: "admission_dispatch", arguments: {} }); }
    if (body.model === "rings-worker") { Effect.runSync(Deferred.succeed(childRequest, undefined)); await Effect.runPromise(Deferred.await(childRelease)); }
    return response(++count);
  }, { plugins: [probe] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    try {
      yield* host.session.prompt({ sessionID: root.id, text: "Inspect native callback ordering." });
      yield* Deferred.await(entered).pipe(Effect.timeout("5 seconds"));
      assert.ok(childID); assert.equal((yield* host.session.context({ sessionID: childID })).filter((m: { type: string }) => m.type === "user").length, 0);
      yield* Deferred.succeed(release, undefined);
      yield* Deferred.await(childRequest).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(returned).pipe(Effect.timeout("5 seconds"));
      assert.equal(promptBeforeProgress, false); assert.equal(progressFinished, true);
      assert.equal(yield* Deferred.isDone(childRelease), false, "native execute returned while child model was still held");
    } finally { yield* Deferred.succeed(release, undefined); yield* Deferred.succeed(childRelease, undefined); }
    yield* host.session.wait({ sessionID: childID }).pipe(Effect.timeout("5 seconds"));
  })));
});


// Installed 2.4.5: @opencode/core/permission/policy exports fromRules,
// evaluate and evaluateAll (import-verified). Native configured policy is
// fromRules(agent, session), last-match, not intersection; a session allow
// suppresses a profile ask. permission.evaluate runs before approval, but after
// configured hard-deny short-circuit (core chunks/generate-nyhn159v.js:221-265).
// Thus simply appending restrictive rules also loses ordered allow exceptions.
// Exercise only-Code-Mode native write, with
// ordered allow exceptions so "collect every restrictive rule" is not sufficient.
for (const scenario of ["ordered-resources", "parent-ask", "child-ask"] as const) {
  test(`native policy conjunction through Code Mode: ${scenario}`, { timeout: 30000 }, async () => {
    const ready = Deferred.makeUnsafe<void>(); const workerRequest = Deferred.makeUnsafe<void>();
    let workerID!: Session.ID; let count = 0; const turns = new Map<string, number>(); let workerCatalog: string[] = [];
    const attempted: Array<{ path: string; codemode: boolean }> = [];
    const asked: Array<{ sessionID: string; action: string; resources: readonly string[]; decision: "once" | "reject" }> = [];
    const allow = { action: "*", resource: "*", effect: "allow" as const };
    const read = { action: "read", resource: "*", effect: "allow" as const };
    const rule = (resource: string, effect: "deny" | "ask" | "allow") => ({ action: "edit", resource, effect });
    const parent = scenario === "ordered-resources" ? [allow, rule("parent-*.txt", "deny"), rule("parent-exception.txt", "allow"), read]
      : scenario === "parent-ask" ? [allow, rule("parent-approved.txt", "ask"), read] : [allow, read];
    const child = scenario === "ordered-resources" ? [allow, rule("child-protected.txt", "deny"), read]
      : scenario === "child-ask" ? [allow, rule("child-*.txt", "ask"), read] : [allow];
    const paths = scenario === "ordered-resources" ? ["parent-protected.txt", "child-protected.txt", "parent-exception.txt"]
      : scenario === "parent-ask" ? ["parent-approved.txt"] : ["child-approved.txt", "child-rejected.txt"];
    const expected = scenario === "ordered-resources" ? [null, null, "approved"] : scenario === "parent-ask" ? ["approved"] : ["approved", null];
    const probe = Plugin.define({ id: `admission-conjunction-${scenario}`, effect: ctx => Effect.gen(function* () {
      // Change exposure only, not the installed native write implementation or
      // its permission checks. No fixture/global configuration is changed.
      yield* ctx.tool.transform(editor => editor.update("write", tool => { tool.options = { ...tool.options, codemode: { pinned: true } }; }));
      yield* ctx.tool.hook("execute.before", event => Effect.sync(() => {
        if (event.tool === "write") attempted.push({ path: (event.input as { path: string }).path, codemode: event.codemode });
      }));
      yield* ctx.session.hook("context", event => Effect.sync(() => {
        if (event.agent === "rings-worker") workerID = Session.ID.make(event.sessionID);
      }));
    }) });
    const f = await fixture(async body => {
      const n = (turns.get(body.model) ?? 0) + 1; turns.set(body.model, n);
      const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
      if (body.model === "ash-nazg" && n === 1) return call("rings_start", { interpretation: "Check policy conjunction", constraints: "Respect both policies", acceptance: "Real native permission decisions" });
      if (body.model === "rings-game-master" && n === 1) return call("rings_plan", { milestone: "plan", artifact: "policy-conjunction", question: "Inspect effective ordered policies" });
      if (body.model === "rings-game-master" && n === 2) return call("rings_assign", { role: "worker", objective: "Validate bounded native writes", boundaries: "Permissions apply to declared fixture paths", acceptance: "Actual allow, ask, deny", dependencies: [], writes: paths });
      if (body.model === "rings-worker" && n === 1) {
        workerCatalog = (body.tools ?? []).map((t: { name: string }) => t.name);
        Effect.runSync(Deferred.succeed(workerRequest, undefined));
        // Catch static denials so both protected resources and the legitimate
        // exception are attempted. Plain reject still ends the native step.
        return call("execute", { code: `const results=[]; for (const path of ${JSON.stringify(paths)}) { try { results.push(await tools.write({path,content:"approved"})); } catch (error) { results.push(String(error)); } } return results;` });
      }
      return response(++count);
    }, { plugins: [probe], workerPermissions: child });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
        if (event.type === "server.connected") { yield* Deferred.succeed(ready, undefined); return; }
        if (event.type !== "permission.asked") return;
        const decision = event.data.resources.includes("child-rejected.txt") ? "reject" : "once";
        asked.push({ sessionID: event.data.sessionID, action: event.data.action, resources: event.data.resources, decision });
        yield* host.permission.reply({ sessionID: event.data.sessionID, requestID: event.data.id, decision });
      })), Effect.forkScoped);
      yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.update({ sessionID: root.id, permissions: parent });
      yield* host.session.prompt({ sessionID: root.id, text: "Exercise conjunction, including approvals." });
      yield* Deferred.await(workerRequest).pipe(Effect.timeout("10 seconds"));
      yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("10 seconds"));
      const files = yield* Effect.promise(() => Promise.all(paths.map(async path => {
        try { return await readFile(join(f.directory, path), "utf8"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
      })));
      console.log(JSON.stringify({ contract: "native-policy-conjunction", scenario, workerCatalog, attempted, asked, paths, files }));
      assert.ok(workerCatalog.includes("execute")); assert.ok(!workerCatalog.includes("write"), "write must be reached through Code Mode only");
      assert.deepEqual(attempted, paths.map(path => ({ path, codemode: true })), "actual native writes must be attempted through Code Mode");
      assert.deepEqual(files, expected, "effective conjunction must preserve protected resources AND an ordered allow exception");
      const approvalPaths = scenario === "ordered-resources" ? [] : paths;
      assert.deepEqual(asked.map(a => ({ action: a.action, resources: [...a.resources], decision: a.decision })), approvalPaths.map(path => ({ action: "edit", resources: [path], decision: path === "child-rejected.txt" ? "reject" : "once" })));
      assert.ok(asked.every(a => a.sessionID === workerID), "approvals belong to the actual native worker");
    })));
  });
}


test("native progress callback failure leaves a created idle child without prompt admission", { timeout: 30000 }, async () => {
  const observed = Deferred.makeUnsafe<void>(); let childID!: Session.ID; let nativeError = ""; let workerRequests = 0; let count = 0; let sent = false; let discovered: string[] = [];
  const probe = Plugin.define({ id: "admission-progress-failure", effect: ctx => ctx.tool.transform(editor => editor.add({
    name: "admission_failed_progress", description: "Observe native behavior when progress throws.", input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
      const native = (yield* ctx.tool.list()).find(t => t.id === "subagent"); assert.ok(native);
      const result = yield* Effect.exit(native.execute({ agent: "rings-worker", description: "Unprompted child", prompt: "Must not reach model" }, { ...context, progress: update => Effect.sync(() => {
        if (typeof update.sessionID === "string") childID = Session.ID.make(update.sessionID);
        throw new Error("injected progress callback failure");
      }) }));
      nativeError = Exit.isFailure(result) ? String(Cause.squash(result.cause)) : "unexpected success";
      discovered = ((yield* ctx.session.list({ parentID: context.sessionID })).data as Session.Info[]).map(s => s.id);
      yield* Deferred.succeed(observed, undefined); return { content: nativeError };
    }).pipe(Effect.orDie),
  })) });
  const f = await fixture(async body => {
    if (body.model === "rings-worker") workerRequests++;
    if (body.model === "ash-nazg" && !sent) { sent = true; return response(++count, { name: "admission_failed_progress", arguments: {} }); }
    return response(++count);
  }, { plugins: [probe] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Inspect throwing native progress." });
    yield* Deferred.await(observed).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const children = ((yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[]).filter(s => s.parentID === root.id);
    assert.equal(children.length, 1); assert.equal(children[0]!.id, childID); assert.deepEqual(discovered, [childID], "plugin session.list({parentID}) discovers the unprompted native child");
    const child = yield* host.session.get({ sessionID: childID });
    assert.equal(child.time.busy, undefined); assert.equal(workerRequests, 0);
    assert.equal((yield* host.session.context({ sessionID: childID })).filter((m: { type: string }) => m.type === "user").length, 0);
    assert.match(nativeError, /injected progress callback failure/);
    console.log(JSON.stringify({ contract: "native-progress-throws", childID, parentID: child.parentID, discovered, workerRequests, nativeError }));
  })));
});
