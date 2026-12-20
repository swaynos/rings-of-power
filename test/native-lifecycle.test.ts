import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, chmodSync, statSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Cause, DateTime, Deferred, Effect, Exit, Fiber, Queue, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Tool } from "@opencode/plugin/effect";
import * as NativeToolRuntime from "@opencode/core/tool/runtime";
import { Store } from "../src/store.js";
import { Engine } from "./procedural-engine.js";
import { reduceHumanNative, stopBoundaryText } from "../src/human-status.js";
import { buildPlugin } from "../src/plugin.js";
import { Admissions, actorMode, admissionKey, confirmedAdmission, currentDispatch, definiteNativeRefusal, intersectNativePolicies, nativeEnvelopeText, nativeOutcome, recoverIteration } from "../src/native-lifecycle.js";

const bounded = <A>(effect: Effect.Effect<A, any, any>) => Effect.runPromise(effect.pipe(Effect.timeout("8 seconds")) as Effect.Effect<A, any>);

function harness(options: { reviewWindow?: number; virtualClock?: boolean } = {}) {
  const artifacts = join(process.cwd(), ".artifacts", "native-lifecycle");
  mkdirSync(artifacts, { recursive: true });
  const path = join(mkdtempSync(join(artifacts, "case-")), "state.sqlite");
  const store = new Store(path); const engine = new Engine(store);
  const w = engine.start("ses_root", "/fixture", { source: "human", text: "Check lifecycle", interpretation: "Goal", constraints: "No edit", acceptance: "Observed" }, "start");
  const d = Object.values(w.dispatches)[0]!;
  const tools: Record<string, any> = {}; const commands: Record<string, any> = {}; const hooks: Record<string, any> = {};
  const calls = { synthetic: 0, boundaries: 0, interrupts: [] as string[], creates: 0 };
  const sessions: Record<string, any> = { ses_root: { id: "ses_root", agent: "ash-nazg", location: { directory: "/fixture" }, metadata: {}, time: {} } };
  const histories: Record<string, any[]> = {};
  const io = {
    events: Stream.never as Stream.Stream<any>,
    synthetic: (_: any): Effect.Effect<any, any> => Effect.sync(() => { calls.synthetic++; return {}; }),
    boundary: (_: any): Effect.Effect<any, any> => Effect.sync(() => { calls.boundaries++; return {}; }),
    interrupt: (i: any): Effect.Effect<any, any> => Effect.sync(() => { calls.interrupts.push(i.sessionID); }),
    wait: (_: any): Effect.Effect<any, any> => Effect.never,
    native: (_: any, c: any): Effect.Effect<any, any, any> => Effect.gen(function* () { calls.creates++; yield* c.progress({ sessionID: "ses_child" }); return {}; }),
  };
  sessions.ses_child = { id: "ses_child", parentID: "ses_root", agent: "rings-game-master", location: { directory: "/fixture" }, metadata: {}, time: {} };
  sessions.ses_duplicate = { ...sessions.ses_child, id: "ses_duplicate" };
  const sequences = new Map<string, number>();
  const context: any = {
    app: { version: "2.6.5" }, location: { directory: "/fixture", project: { canonical: "/fixture" } }, options: {},
    agent: { transform: () => Effect.void, get: () => Effect.succeed({ data: { model: { providerID: "fixture", id: "fixture" }, permissions: [] } }), list: () => Effect.succeed({ data: [] }) },
    rpc: { register: () => Effect.void }, event: { subscribe: () => io.events.pipe(Stream.map(event => {
      if (event.durable) return event;
      const sid = event.data.sessionID; const seq = (sequences.get(sid) ?? 0) + 1; sequences.set(sid, seq);
      return { ...event, durable: { aggregateID: sid, seq, version: 1 } };
    })) },
    permission: { hook: (name: string, fn: any) => Effect.sync(() => { hooks[`permission.${name}`] = fn; }) },
    tool: { list: () => Effect.succeed([{ id: "subagent", execute: (i: any, c: any) => io.native(i, c) }]), hook: (name: string, fn: any) => Effect.sync(() => { hooks[name] = fn; }), transform: (fn: any) => Effect.sync(() => fn({ namespace() {}, add(t: any) { tools[t.name] = t; } })) },
    command: { transform: (fn: any) => Effect.sync(() => fn({ add(c: any) { commands[c.name] = c; } })) },
    session: {
      get: (i: any) => Effect.sync(() => sessions[i.sessionID]),
      context: (i: any) => Effect.succeed(histories[i.sessionID] ?? []),
      update: (i: any) => Effect.sync(() => Object.assign(sessions[i.sessionID], i)),
      synthetic: (i: any) => i.metadata?.ringsStopBoundary ? io.boundary(i) : io.synthetic(i), interrupt: (i: any) => io.interrupt(i),
      wait: (i: any) => io.wait(i),
      hook: (name: string, fn: any) => Effect.sync(() => { hooks[name] = fn; }),
    },
  };
  let n = 0;
  const caller: any = { sessionID: "ses_root", agent: "ash-nazg", messageID: "msg_fixture", id: "call_fixture", progress: () => Effect.void, tool: {} };
  const invoke = (name: string, input: any = {}) => tools[name].execute(input, { ...caller, id: `call_${++n}` });
  const command = (name: string, text = "", sessionID = "ses_root") => commands[name].execute({ sessionID, prompt: { text } });
  const run = (body: () => Effect.Effect<any, any, any>) => {
    const program = Effect.scoped(Effect.gen(function* () {
     yield* buildPlugin({ statePath: path, ...options }).effect(context);
     return yield* body();
    }));
    return bounded(options.virtualClock ? program.pipe(Effect.provide(TestClock.layer())) : program).finally(() => store.close());
  };
  return { store, engine, id: w.id, d, tools, hooks, calls, sessions, histories, io, context, caller, invoke, command, run };
}

test("unscoped Doctor detects old writer and missing council contracts without upgrading or resuming", async () => {
  const f = harness();
  f.engine.stop(f.id, "private-historical-stop");
  f.store.change(f.id, "private-historical-contract", w => { delete w!.coordination; delete w!.goal; return w!; });
  f.store.db.prepare("UPDATE contract SET version=1").run();
  let rpc: any;
  f.context.rpc.register = (_definition: unknown, methods: unknown) => Effect.sync(() => { rpc = methods; });
  await f.run(() => Effect.gen(function* () {
    const before = f.store.get(f.id)!;
    const report = yield* rpc.doctor({});
    assert.match(report.text, /Store writer epoch: 1/);
    assert.match(report.text, /Existing council contracts require explicit stopped upgrade/);
    assert.ok(report.text.includes(f.id));
    assert.deepEqual(f.store.get(f.id), before);
    assert.equal(f.store.writerEpoch(), 1);
    assert.equal(f.calls.creates, 0);
    assert.equal(f.calls.synthetic, 0);
  }));
});

test("missing model is an actionable pre-admission failure, not empty success; repair continues the same pending dispatch", async () => {
  const f = harness(); let configured = false;
  f.context.agent.get = () => Effect.succeed({ data: { model: configured ? { providerID: "fixture", id: "fixture" } : undefined, permissions: [] } });
  await f.run(() => Effect.gen(function* () {
    const before = f.store.get(f.id)!;
    const failure = JSON.parse((yield* f.invoke("continue")).content);
    assert.equal(failure.failures.length, 1);
    assert.equal(failure.failures[0].id, f.d.id);
    assert.equal(failure.failures[0].state, "pending");
    assert.match(failure.failures[0].error, /Explicit model required for rings-game-master/);
    assert.match(failure.failures[0].next, /registered parent/);
    assert.equal(f.calls.creates, 0);
    assert.deepEqual(f.store.get(f.id), before, "preflight failure must not claim an admission or append a snapshot");
    configured = true;
    const repaired = JSON.parse((yield* f.invoke("continue")).content);
    assert.equal(repaired.failures.length, 0);
    assert.equal(f.calls.creates, 1);
    const current = f.store.get(f.id)!;
    assert.equal(current.dispatches[f.d.id]!.state, "started");
    assert.equal(current.actors.gm!.sessionID, "ses_child");
    assert.equal(Object.keys(current.dispatches).length, 1);
    yield* f.invoke("continue");
    assert.equal(f.calls.creates, 1);
  }));
});

test("failed status-scope persistence cannot leave historical humanExecution as managed authority", async () => {
  const f = harness(); const notices: string[] = [];
  f.store.change(f.id, "historic-status-scope", w => {
    w!.state = "stopped"; w!.humanExecution = true;
    w!.dispatches[f.d.id]!.state = "cancelled";
    w!.rootStatus = { epoch: "old-scope", terminalSequence: 0, orphaned: {} };
    return w!;
  });
  f.io.synthetic = i => Effect.sync(() => { f.calls.synthetic++; notices.push(i.text); return {}; });
  const original = Store.prototype.change;
  Store.prototype.change = function(id, operation, apply) {
    if (operation.startsWith("status-scope:")) throw new Error("PRIVATE-RECORD-BODY-MUST-NOT-LOG");
    return original.call(this, id, operation, apply);
  };
  try {
    await f.run(() => Effect.gen(function* () {
      const context = yield* f.hooks.context({ sessionID: "ses_root", agent: "ash-nazg", tools: { execute: {}, shell: {} }, system: [] }).pipe(Effect.exit);
      assert.ok(Exit.isFailure(context));
      assert.match(String(Exit.isFailure(context) ? Cause.squash(context.cause) : ""), /could not initialize/);
      const write = yield* f.hooks["execute.before"]({ sessionID: "ses_root", agent: "ash-nazg", tool: "shell" }).pipe(Effect.exit);
      assert.ok(Exit.isFailure(write));
      const permission = { sessionID: "ses_root", agent: "ash-nazg", action: "edit", resources: ["source.ts"], effect: "allow" };
      yield* f.hooks["permission.evaluate"](permission);
      assert.equal(permission.effect, "deny");
      yield* f.command("rings-doctor");
      assert.match(notices.join("\n"), /initialization failed/);
      assert.doesNotMatch(notices.join("\n"), /PRIVATE-RECORD/);
      assert.equal(f.calls.creates, 0);
      assert.equal(f.calls.boundaries, 0);
    }));
  } finally { Store.prototype.change = original; }
});

test("unavailable native executor reports the exact pending dispatch without claiming child creation", async () => {
  const f = harness(); f.context.tool.list = () => Effect.succeed([]);
  await f.run(() => Effect.gen(function* () {
    const receipt = JSON.parse((yield* f.invoke("continue")).content);
    assert.equal(receipt.failures.length, 1);
    assert.match(receipt.failures[0].error, /executor is unavailable/);
    assert.equal(receipt.failures[0].state, "pending");
    assert.equal(f.calls.creates, 0);
    assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "pending");
  }));
});

for (const lifecycle of ["active", "stopped", "closed"] as const) test(`${lifecycle}: 10,000 scheduler checks keep unchanged cancellation, event bytes, and lease traffic bounded`, async () => {
  const f = harness({ virtualClock: true }); let attempts = 0;
  f.store.change(f.id, "historical-obligation", w => {
    w!.state = lifecycle;
    if (lifecycle === "closed") w!.acceptedArtifact = "historical";
    w!.dispatches[f.d.id]!.state = "cancelled";
    w!.dispatches[f.d.id]!.observedSessions = ["ses_child"];
    w!.cancellations.ses_child = "pending:original";
    return w!;
  });
  f.io.interrupt = () => Effect.suspend(() => { attempts++; return Effect.fail(new Error("unchanged native failure")); });
  await f.run(() => Effect.gen(function* () {
    const projection = f.store.get(f.id)!;
    const bytes = () => f.store.db.prepare("SELECT count(*) AS count,sum(octet_length(body)) AS bytes FROM events WHERE workflow=?").get(f.id);
    const before = bytes();
    const changes = () => f.store.db.prepare("PRAGMA data_version").get();
    const changed = changes();
    yield* TestClock.adjust("10000 seconds");
    assert.equal(attempts, 8, "automatic retries pause after the defined attempt budget");
    assert.deepEqual(f.store.get(f.id), projection, "unknown remains blocked; no unchanged maintenance snapshots");
    assert.deepEqual(bytes(), before);
    assert.deepEqual(changes(), changed, "empty drains must not write leases");
    assert.equal(f.calls.creates, 0); assert.equal(f.calls.synthetic, 0);
    yield* f.command("rings-doctor");
    assert.equal(f.calls.synthetic, 1, "doctor is an explicit zero-model diagnostic only");
  }));
});

test("unrelated native terminal events do not reset an exhausted cancellation budget", async () => {
  const f = harness({ virtualClock: true }); let attempts = 0;
  const events = Effect.runSync(Queue.unbounded<any>()); f.io.events = Stream.fromQueue(events);
  f.store.change(f.id, "two-obligations", w => {
    w!.state = "closed"; w!.acceptedArtifact = "historical"; w!.dispatches[f.d.id]!.state = "cancelled";
    w!.dispatches[f.d.id]!.observedSessions = ["ses_child", "ses_duplicate"];
    w!.cancellations = { ses_child: "pending:A", ses_duplicate: "confirmed" }; return w!;
  });
  f.io.interrupt = () => Effect.suspend(() => { attempts++; return Effect.fail(new Error("unchanged A failure")); });
  await f.run(() => Effect.gen(function* () {
    yield* TestClock.adjust("200 seconds"); assert.equal(attempts, 8);
    for (let i = 0; i < 12; i++) {
      const id = `evt_unrelated_B_${i}`;
      yield* Queue.offer(events, { type: "session.execution.succeeded", id, data: { sessionID: "ses_duplicate" } });
      while (!f.store.hasOperation(f.id, `native-outcome:${id}`)) yield* Effect.yieldNow;
    }
    assert.equal(attempts, 8, "B events carry no fresh evidence about A");
    yield* TestClock.adjust("120 seconds"); assert.equal(attempts, 8);
    f.io.interrupt = () => Effect.sync(() => { attempts++; });
    yield* Queue.offer(events, { type: "session.execution.succeeded", id: "evt_A_settled", data: { sessionID: "ses_child" } });
    while (f.store.get(f.id)!.cancellations.ses_child !== "confirmed") yield* Effect.yieldNow;
    assert.equal(attempts, 9, "fresh A evidence rearms A only");
    assert.equal(f.calls.creates, 0);
  }));
});

test("a token replaced during the eighth inspection receives its own fresh cancellation budget", async () => {
  const f = harness({ virtualClock: true }); let attempts = 0;
  f.store.change(f.id, "old-obligation", w => {
    w!.state = "closed"; w!.acceptedArtifact = "historical"; w!.dispatches[f.d.id]!.state = "cancelled";
    w!.dispatches[f.d.id]!.observedSessions = ["ses_child"]; w!.cancellations.ses_child = "pending:old"; return w!;
  });
  const entered = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>();
  f.io.interrupt = () => Effect.gen(function* () {
    attempts++;
    if (attempts === 8) { yield* Deferred.succeed(entered, undefined); yield* Deferred.await(release); }
    return yield* Effect.fail(new Error("unchanged native failure"));
  });
  await f.run(() => Effect.gen(function* () {
    const advance = yield* TestClock.adjust("400 seconds").pipe(Effect.forkScoped);
    yield* Deferred.await(entered);
    f.store.change(f.id, "fresh-token-during-old-inspection", w => { w!.cancellations.ses_child = "pending:new"; return w!; });
    yield* Deferred.succeed(release, undefined); yield* Fiber.join(advance);
    assert.ok(attempts > 8, "the new token must be inspected, not inherit the old exhausted counter");
    assert.equal(attempts, 16, "each of the two obligations gets at most eight automatic attempts");
    assert.match(f.store.get(f.id)!.cancellations.ses_child!, /unconfirmed/);
    assert.equal(f.calls.creates, 0);
  }));
});

test("same-owner acquisition is not reentrant; expired owners cannot renew or release a successor", () => {
  const store = new Store(":memory:");
  try {
    assert.equal(store.acquire("w", "token-a", 100, 30), true);
    assert.equal(store.acquire("w", "token-a", 101, 30), false);
    assert.equal(store.acquire("w", "token-b", 131, 30), true);
    assert.equal(store.renew("w", "token-a", 132, 30), false);
    store.release("w", "token-a"); assert.equal(store.owns("w", "token-b", 132), true);
  } finally { store.close(); }
});

test("local admission is nonreentrant and scheduler errors do not swallow shutdown", async () => {
  const store = new Store(":memory:"); const lock = new Admissions(store); let nested = false; let reports = 0;
  try {
    await bounded(Effect.gen(function* () {
      yield* lock.run("w", () => lock.run("w", () => Effect.sync(() => { nested = true; })));
      assert.equal(nested, false);
      yield* recoverIteration(Effect.fail("injected"), () => Effect.sync(() => { reports++; }));
      yield* recoverIteration(Effect.sync(() => { reports++; }), () => Effect.void);
      const interrupted = yield* recoverIteration(Effect.interrupt, () => Effect.sync(() => { reports += 100; })).pipe(Effect.exit);
      assert.ok(Exit.isFailure(interrupted) && Cause.hasInterrupts(interrupted.cause));
      assert.equal(reports, 2);
    }));
  } finally { store.close(); }
});

test("rejected existing stores retain permissions and journal mode", () => {
  for (const unsupported of [false, true]) {
    const path = join(mkdtempSync(join(tmpdir(), "rings-contract-reject-")), "unrelated.sqlite");
    const db = new DatabaseSync(path);
    db.exec(unsupported ? "CREATE TABLE contract(version INTEGER); INSERT INTO contract VALUES(99);" : "CREATE TABLE unrelated(value TEXT);");
    db.close(); chmodSync(path, 0o640);
    assert.throws(() => new Store(path), /not a Rings|Unsupported/);
    assert.equal(statSync(path).mode & 0o777, 0o640);
    const check = new DatabaseSync(path, { readOnly: true });
    assert.equal((check.prepare("PRAGMA journal_mode").get() as any).journal_mode, "delete"); check.close();
  }
});

test("native policy intersection preserves ordered exceptions and cannot broaden either side", () => {
  const allow = { action: "*", resource: "*", effect: "allow" as const };
  const child = [allow, { action: "edit", resource: "*", effect: "deny" as const }, { action: "edit", resource: "allowed.ts", effect: "allow" as const }];
  assert.equal(intersectNativePolicies("allow", "edit", ["blocked.ts"], [[allow], child]), "deny");
  assert.equal(intersectNativePolicies("allow", "edit", ["allowed.ts"], [[allow], child]), "allow");
  assert.equal(intersectNativePolicies("deny", "edit", ["allowed.ts"], [[allow], child]), "deny");
  assert.equal(intersectNativePolicies("allow", "edit", ["allowed.ts"], [[{ action: "*", resource: "*", effect: "ask" }], child]), "ask");
  assert.equal(intersectNativePolicies("allow", "edit", ["allowed.ts"], [[{ action: "read", resource: "*.env", effect: "ask" }], [allow]]), "allow");
});

test("only installed typed pre-admission permission/depth failures establish definite refusal", () => {
  assert.equal(definiteNativeRefusal({ _tag: "Permission.DeclinedError" }), true);
  assert.equal(definiteNativeRefusal(new Tool.Error({ message: "Subagent denied: rings-worker", error: { _tag: "Permission.BlockedError" } })), true);
  assert.equal(definiteNativeRefusal(new Tool.Error({ message: "Subagent depth limit reached (3)." })), true);
  assert.equal(definiteNativeRefusal(new Error("Subagent denied: rings-worker")), false);
  assert.equal(definiteNativeRefusal(new Tool.Error({ message: "Subagent denied: rings-worker", error: { _tag: "Transport.Error" } })), false);
});

test("Wizard dispute annotation survives native codeMode projection without making worker dispute mandatory", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    const schema = NativeToolRuntime.definition(f.tools.assign, true).inputSchema as {
      required?: string[]; properties: Record<string, { type?: string; description?: string }>;
    };
    assert.equal(schema.properties.dispute!.type, "string");
    assert.equal(schema.properties.dispute!.description, "For a Wizard, the EXACT existing concern ID (concern-...) from rings.status/the review record. Never the question, claim, or descriptive prose. The concern must remain unresolved and have a direct response attempt.");
    assert.ok(!schema.required?.includes("dispute"));
    const worker = { role: "worker", objective: "Bounded fixture", boundaries: "Read only", acceptance: "Report", dependencies: [], writes: [] };
    const parsed = yield* Effect.promise(async () => f.tools.assign.input["~standard"].validate(worker));
    assert.deepEqual(parsed, { value: worker });
  }));
});

for (const transition of ["stop", "correction", "classification"] as const) {
  test(`delivery crossing ${transition} re-arms cancellation after an earlier confirmed interrupt`, async () => {
    const f = harness();
    f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
    await f.run(() => Effect.gen(function* () {
      const entered = yield* Deferred.make<void>(); const release = yield* Deferred.make<void>();
      f.io.synthetic = () => Effect.gen(function* () { f.calls.synthetic++; yield* Deferred.succeed(entered, undefined); yield* Deferred.await(release); return {}; });
      const delivery = yield* f.invoke("message", { to: "gm", text: "Work marker" }).pipe(Effect.forkScoped);
      yield* Deferred.await(entered);
      if (transition === "stop") yield* f.command("rings-stop");
      else if (transition === "correction") { f.engine.correct(f.id, "correction", "human-2", "Changed objective"); }
      else f.engine.humanInput(f.id, "human-2", "Await classification");
      const previousInterrupts = f.calls.interrupts.length;
      yield* Deferred.succeed(release, undefined); yield* Fiber.join(delivery);
      const current = f.store.get(f.id)!;
      assert.equal(Object.values(current.messages).find(m => m.text === "Work marker")!.state, "cancelled");
      assert.equal(current.cancellations.ses_child, "confirmed");
      assert.ok(f.calls.interrupts.length > previousInterrupts);
      assert.equal(Object.keys(current.background).length, 0);
    }));
  });
}

test("late child discovery is durable before failed interrupt and remains uncertain across Stop", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    const entered = yield* Deferred.make<void>(); const release = yield* Deferred.make<void>();
    f.io.native = (_, c) => Effect.gen(function* () { f.calls.creates++; yield* Deferred.succeed(entered, undefined); yield* Deferred.await(release); yield* c.progress({ sessionID: "ses_child" }); return {}; });
    f.io.interrupt = i => i.sessionID === "ses_child" ? Effect.fail(new Error("injected interrupt failure")) : Effect.void;
    const native = yield* f.invoke("continue").pipe(Effect.exit, Effect.forkScoped);
    yield* Deferred.await(entered); yield* f.command("rings-stop");
    yield* Deferred.succeed(release, undefined); yield* Fiber.join(native);
    const current = f.store.get(f.id)!;
    assert.deepEqual(current.dispatches[f.d.id]!.observedSessions, ["ses_child"]);
    assert.equal(current.dispatches[f.d.id]!.state, "uncertain");
    assert.match(current.cancellations.ses_child!, /unconfirmed/);
    yield* f.command("rings-resume").pipe(Effect.exit);
    assert.equal(f.store.get(f.id)!.state, "stopped");
    assert.equal(f.calls.creates, 1);
  }));
});

test("unobserved native error is unknown and is never automatically replayed", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    f.io.native = () => Effect.gen(function* () { f.calls.creates++; return yield* Effect.fail(new Tool.Error({ message: "transport lost after possible admission" })); });
    yield* f.invoke("continue");
    assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "uncertain");
    yield* f.command("rings-stop"); yield* f.command("rings-resume").pipe(Effect.exit); yield* f.invoke("continue").pipe(Effect.exit);
    assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "uncertain");
    assert.equal(f.calls.creates, 1);
  }));
});

test("native return crossing Stop re-arms a child that Stop had already confirmed interrupted", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    const progress = yield* Deferred.make<void>(); const release = yield* Deferred.make<void>();
    f.io.native = (_, c) => Effect.gen(function* () { yield* c.progress({ sessionID: "ses_child" }); yield* Deferred.succeed(progress, undefined); yield* Deferred.await(release); return {}; });
    const native = yield* f.invoke("continue").pipe(Effect.forkScoped);
    yield* Deferred.await(progress); yield* f.command("rings-stop");
    const interrupted = f.calls.interrupts.filter(s => s === "ses_child").length;
    assert.notEqual(f.store.get(f.id)!.cancellations.ses_child, "confirmed");
    yield* Deferred.succeed(release, undefined); yield* Fiber.join(native);
    assert.ok(f.calls.interrupts.filter(s => s === "ses_child").length > interrupted);
    assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "uncertain");
    assert.equal(f.store.get(f.id)!.cancellations.ses_child, "confirmed");
  }));
});

test("an already-bound actor cannot claim another pending native creation", async () => {
  const f = harness(); f.engine.bind(f.id, f.d.id, "ses_child");
  await f.run(() => Effect.gen(function* () {
    yield* f.invoke("continue");
    assert.equal(f.calls.creates, 0);
    assert.equal(f.store.get(f.id)!.actors.gm!.sessionID, "ses_child");
  }));
});

test("a duplicate native child is recorded and cancelled without replacing the persistent actor", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    f.io.native = (_, c) => Effect.gen(function* () { yield* c.progress({ sessionID: "ses_child" }); yield* c.progress({ sessionID: "ses_duplicate" }); return {}; });
    yield* f.invoke("continue");
    const current = f.store.get(f.id)!;
    assert.equal(current.actors.gm!.sessionID, "ses_child");
    assert.deepEqual(current.dispatches[f.d.id]!.observedSessions, ["ses_child", "ses_duplicate"]);
    assert.equal(current.cancellations.ses_duplicate, "confirmed");
    assert.ok(f.calls.interrupts.includes("ses_duplicate"));
  }));
});

test("human reconciliation requires verified lineage, marker, and quiescence; no model tool exposes it", async () => {
  const f = harness();
  f.store.change(f.id, "uncertain", w => { w!.dispatches[f.d.id]!.state = "uncertain"; return w!; });
  f.engine.stop(f.id, "stop");
  await f.run(() => Effect.gen(function* () {
    assert.equal(f.tools.reconcile, undefined);
    const input = JSON.stringify({ dispatch: f.d.id, session: "ses_child", action: "attach" });
    const refused = yield* f.command("rings-reconcile", input).pipe(Effect.exit);
    assert.ok(Exit.isFailure(refused)); assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "uncertain");
    f.histories.ses_child = [{ type: "user", text: `[Rings dispatch ${f.d.id}; actor gm; objective 1]` }];
    yield* f.command("rings-reconcile", input);
    assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "started");
    assert.equal(f.store.get(f.id)!.actors.gm!.sessionID, "ses_child");
    assert.equal(f.calls.creates, 0);
    yield* f.command("rings-resume");
    assert.equal(f.store.get(f.id)!.state, "active");
  }));
});

test("pending human classification and stale ancestry block managed native context preparation", async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  await f.run(() => Effect.gen(function* () {
    f.engine.humanInput(f.id, "human-2", "Change scope");
    const event = { sessionID: "ses_child", agent: "rings-game-master", tools: {}, system: [] };
    const outcome = yield* f.hooks.context(event).pipe(Effect.exit);
    assert.ok(Exit.isFailure(outcome) && Cause.hasInterrupts(outcome.cause));
    const before = f.calls.synthetic;
    yield* f.invoke("message", { to: "gm", text: "Must not wake while classification pending" }).pipe(Effect.exit);
    assert.equal(f.calls.synthetic, before);
  }));
});

test("managed descendants cannot prepare a model step beneath a stale ancestor", async () => {
  const f = harness();
  f.store.change(f.id, "stale-owner", w => {
    w!.actors.owner = { id: "owner", role: "owner", parent: "gm", sessionID: "ses_owner", assignment: "owner-assignment" };
    w!.assignments["owner-assignment"] = { id: "owner-assignment", actor: "owner", owner: "gm", revision: 1, objective: "Old work", boundaries: "Read only", acceptance: "Evidence", dependencies: [], writes: [], state: "stale", evidence: [], changedAtSequence: 1 };
    w!.actors.worker = { id: "worker", role: "worker", parent: "owner", sessionID: "ses_worker" };
    return w!;
  });
  f.sessions.ses_worker = { id: "ses_worker", agent: "rings-worker", location: { directory: "/fixture" }, metadata: {}, time: {} };
  await f.run(() => Effect.gen(function* () {
    const outcome = yield* f.hooks.context({ sessionID: "ses_worker", agent: "rings-worker", tools: {}, system: [] }).pipe(Effect.exit);
    assert.ok(Exit.isFailure(outcome) && Cause.hasInterrupts(outcome.cause));
  }));
});

test("a scheduler iteration failure is visible and a later tick still runs", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    const original = Store.prototype.ids;
    let attempts = 0;
    const recovered = yield* Deferred.make<void>();
    Store.prototype.ids = function () {
      attempts++;
      if (attempts === 1) throw new Error("injected scheduler inventory failure");
      if (attempts >= 2) Deferred.doneUnsafe(recovered, Exit.succeed(undefined));
      return original.call(this);
    };
    try {
      yield* Deferred.await(recovered);
      assert.ok(attempts >= 2);
      assert.equal(f.calls.creates, 0);
    } finally { Store.prototype.ids = original; }
  }));
});

test("closed workflows still retry orphan cancellation without waking a model", async () => {
  const f = harness(); let attempts = 0;
  f.store.change(f.id, "historical-closed-obligation", w => {
    w!.state = "closed"; w!.acceptedArtifact = "historical";
    w!.dispatches[f.d.id]!.state = "cancelled"; w!.dispatches[f.d.id]!.observedSessions = ["ses_child"];
    w!.cancellations.ses_child = "pending"; return w!;
  });
  const confirmed = Deferred.makeUnsafe<void>();
  f.io.interrupt = () => Effect.suspend(() => {
    attempts++;
    if (attempts === 1) return Effect.fail(new Error("temporary native cancellation failure"));
    return Deferred.succeed(confirmed, undefined);
  });
  await f.run(() => Effect.gen(function* () {
    const orphanStep = yield* f.hooks.context({ sessionID: "ses_child", agent: "rings-game-master", tools: {}, system: [] }).pipe(Effect.exit);
    assert.ok(Exit.isFailure(orphanStep) && Cause.hasInterrupts(orphanStep.cause));
    yield* Deferred.await(confirmed);
    // The interrupt receipt is followed by native idle inspection/persistence.
    yield* Effect.gen(function* () { while (f.store.get(f.id)!.cancellations.ses_child !== "confirmed") yield* Effect.sleep("5 millis"); });
    assert.equal(f.store.get(f.id)!.state, "closed");
    assert.equal(f.calls.synthetic, 0); assert.equal(f.calls.creates, 0);
    assert.ok(attempts >= 2);
  }));
});

for (const blocker of ["none", "join-timeout", "join-error", "newer-execution", "changed-record", "native-admission"] as const)
test(`integrated acceptance reconciles stale native activity only with positive current idle proof: ${blocker}`, async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "quiescent-plan", "plan", "plan-v1", "Review the bounded artifact");
  for (const d of Object.values(f.store.get(f.id)!.dispatches).filter(d => d.actor !== "gm")) {
    const sid = `ses_${d.actor}`;
    f.sessions[sid] = { id: sid, agent: `rings-${d.actor}`, location: { directory: "/fixture" }, metadata: {}, time: {} };
    f.engine.bind(f.id, d.id, sid); f.engine.transitionDispatch(f.id, d.id, "started");
  }
  for (const r of Object.values(f.store.get(f.id)!.reviews)) f.engine.reviewResult(f.id, `ses_${r.perspective}`, `answer:${r.id}`, r.id, "Inspected current source");
  f.engine.plan(f.id, "ses_child", "quiescent-acceptance", "acceptance", "artifact-v1", "Inspect integrated behavior");
  for (const r of Object.values(f.store.get(f.id)!.reviews).filter(r => r.milestone === "acceptance")) f.engine.reviewResult(f.id, `ses_${r.perspective}`, `answer:${r.id}`, r.id, "Current behavior checked");
  f.engine.evidence(f.id, "ses_child", "quiescent-evidence", { artifact: "artifact", identity: "artifact-v1", method: "Current behavioral check", result: "pass", behavior: "Verified", limits: "Deterministic fixture" });
  const key = "execution:ses_narya";
  f.store.change(f.id, "private-stale-native-record", w => {
    w!.background[key] = { sessionID: "ses_narya", kind: "native-execution:evt_old" };
    if (blocker === "native-admission") w!.background["admission:unconfirmed"] = { sessionID: "ses_narya", kind: "native-admission:unknown" };
    return w!;
  });
  f.sessions.ses_narya.time = { busy: DateTime.makeUnsafe(200), idle: DateTime.makeUnsafe(100) };
  let joins = 0;
  f.io.wait = () => Effect.suspend(() => {
    joins++;
    if (blocker === "join-timeout") return Effect.never;
    if (blocker === "join-error") return Effect.fail(new Error("Native wait unavailable"));
    if (blocker === "newer-execution") f.sessions.ses_narya.time.busy = DateTime.makeUnsafe(300);
    if (blocker === "changed-record") f.store.change(f.id, "private-new-native-record", w => { w!.background[key]!.kind = "native-execution:evt_new"; return w!; });
    return Effect.void;
  });
  await f.run(() => Effect.gen(function* () {
    const result = yield* f.tools.accept.execute({ artifact: "artifact-v1", evidence: Object.keys(f.store.get(f.id)!.evidence), summary: "Current integrated observation" },
      { ...f.caller, sessionID: "ses_child", agent: "rings-game-master" }).pipe(Effect.exit);
    const observed = f.store.get(f.id)!;
    if (blocker === "none") {
      assert.ok(Exit.isSuccess(result), `Positive current native join must release only the stale activity: ${String(result)}`);
      assert.equal(observed.state, "closed"); assert.equal(observed.background[key], undefined);
      assert.ok(joins > 0); assert.equal(DateTime.toEpochMillis(f.sessions.ses_narya.time.idle), 100, "Native timestamps must not be forged");
    } else {
      assert.ok(Exit.isFailure(result)); assert.equal(observed.state, "active");
      if (blocker !== "native-admission") assert.ok(observed.background[key], "Unproven or newer activity must remain fenced");
      else assert.ok(observed.background["admission:unconfirmed"], "A positive join never clears an unknown admission");
    }
    assert.equal(f.calls.creates, 0);
  }));
});

test("component acceptance reconciles only its reporter, not an unrelated uninspectable native actor", async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "scoped-component-plan", "plan", "component-plan", "Inspect the bounded component");
  for (const d of Object.values(f.store.get(f.id)!.dispatches).filter(d => d.actor !== "gm")) {
    const sid = `ses_${d.actor}`;
    f.sessions[sid] = { id: sid, agent: `rings-${d.actor}`, location: { directory: "/fixture" }, metadata: {}, time: {} };
    f.engine.bind(f.id, d.id, sid); f.engine.transitionDispatch(f.id, d.id, "started");
  }
  f.engine.assign(f.id, "ses_child", "scoped-component", { role: "worker", objective: "Read-only component", boundaries: "No writes", acceptance: "Passing observation", dependencies: [], writes: [] });
  const task = Object.values(f.store.get(f.id)!.assignments)[0]!;
  const dispatch = Object.values(f.store.get(f.id)!.dispatches).find(d => d.actor === task.actor)!;
  f.engine.bind(f.id, dispatch.id, "ses_duplicate"); f.engine.transitionDispatch(f.id, dispatch.id, "started");
  f.sessions.ses_duplicate = { ...f.sessions.ses_duplicate, agent: "rings-worker", parentID: "ses_child", time: { busy: DateTime.makeUnsafe(200), idle: DateTime.makeUnsafe(100) } };
  f.engine.evidence(f.id, "ses_duplicate", "component-proof", { artifact: "component", identity: "component-v1", method: "Native observation", result: "pass", behavior: "Verified", limits: "Component only" });
  f.engine.result(f.id, "ses_duplicate", "component-result", task.id, "Observed", Object.keys(f.store.get(f.id)!.evidence));
  f.store.change(f.id, "private-unrelated-native-activity", w => {
    w!.background["execution:ses_duplicate"] = { sessionID: "ses_duplicate", kind: "native-execution:evt_component" };
    w!.background["execution:ses_unrelated"] = { sessionID: "ses_unrelated", kind: "native-execution:evt_unrelated" };
    return w!;
  });
  f.context.session.get = (i: any) => i.sessionID === "ses_unrelated" ? Effect.fail(new Error("Unrelated actor unavailable")) : Effect.sync(() => f.sessions[i.sessionID]);
  f.io.wait = () => Effect.void;
  await f.run(() => Effect.gen(function* () {
    yield* f.tools.accept_assignment.execute({ assignment: task.id }, { ...f.caller, sessionID: "ses_child", agent: "rings-game-master" });
    const observed = f.store.get(f.id)!;
    assert.equal(observed.assignments[task.id]!.state, "accepted");
    assert.equal(observed.background["execution:ses_duplicate"], undefined);
    assert.ok(observed.background["execution:ses_unrelated"], "Unrelated uncertainty is preserved without fencing this component");
    assert.equal(f.calls.creates, 0);
  }));
});

test("post-closure cancellation joins native idle after accepted caller and queued wake, despite stale busy time", async () => {
  const f = harness();
  const queue = Effect.runSync(Queue.unbounded<any>());
  f.io.events = Stream.fromQueue(queue);
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "close-plan", "plan", "plan-v1", "Inspect the bounded plan");
  for (const d of Object.values(f.store.get(f.id)!.dispatches).filter(d => d.actor !== "gm")) {
    const sid = `ses_${d.actor}`;
    f.sessions[sid] = { id: sid, agent: `rings-${d.actor}`, location: { directory: "/fixture" }, metadata: {}, time: {} };
    f.engine.bind(f.id, d.id, sid); f.engine.transitionDispatch(f.id, d.id, "started");
  }
  for (const r of Object.values(f.store.get(f.id)!.reviews)) f.engine.reviewResult(f.id, `ses_${r.perspective}`, `answer:${r.id}`, r.id, "Inspected; no material concern");
  f.engine.plan(f.id, "ses_child", "close-artifact", "acceptance", "artifact-v1", "Inspect integrated artifact");
  for (const r of Object.values(f.store.get(f.id)!.reviews).filter(r => r.milestone === "acceptance")) f.engine.reviewResult(f.id, `ses_${r.perspective}`, `answer:${r.id}`, r.id, "Inspected current evidence; no material concern");
  f.engine.evidence(f.id, "ses_child", "close-evidence", { artifact: "artifact", identity: "artifact-v1", method: "Deterministic current check", result: "pass", behavior: "Verified", limits: "Fixture" });
  // The closing caller is legitimately still executing rings.accept.
  f.sessions.ses_child.time = { busy: DateTime.makeUnsafe(200) };
  await f.run(() => Effect.gen(function* () {
    const idle = yield* Deferred.make<void>();
    const joined = yield* Deferred.make<void>();
    let joins = 0;
    f.io.wait = i => Effect.gen(function* () {
      assert.equal(i.sessionID, "ses_child");
      joins++;
      yield* Deferred.await(idle);
      yield* Deferred.succeed(joined, undefined);
    });
    yield* f.tools.accept.execute({ artifact: "artifact-v1", evidence: Object.keys(f.store.get(f.id)!.evidence), summary: "Current checks and all Three responses support acceptance" },
      { ...f.caller, sessionID: "ses_child", agent: "rings-game-master" });
    assert.equal(f.store.get(f.id)!.state, "closed");
    assert.deepEqual(f.store.get(f.id)!.cancellations, {});
    const messagesAtClose = structuredClone(f.store.get(f.id)!.messages);
    // Native pendingWake starts after acceptance, then the existing context
    // fence interrupts before inference. Native may retain historical busy time.
    yield* Queue.offer(queue, { id: "evt_queued_gm_wake", type: "session.execution.started", data: { sessionID: "ses_child" } });
    yield* Effect.gen(function* () { while (!f.store.get(f.id)!.cancellations.ses_child) yield* Effect.sleep("5 millis"); });
    const fenced = yield* f.hooks.context({ sessionID: "ses_child", agent: "rings-game-master", tools: {}, system: [] }).pipe(Effect.exit);
    assert.ok(Exit.isFailure(fenced) && Cause.hasInterrupts(fenced.cause));
    yield* Effect.gen(function* () { while (!f.calls.interrupts.includes("ses_child")) yield* Effect.sleep("5 millis"); });
    assert.notEqual(f.store.get(f.id)!.cancellations.ses_child, "confirmed", "interrupt acknowledgement alone is not idle proof");
    yield* Deferred.succeed(idle, undefined);
    yield* Deferred.await(joined).pipe(Effect.timeout("3 seconds"));
    yield* Effect.gen(function* () { while (f.store.get(f.id)!.cancellations.ses_child !== "confirmed") yield* Effect.sleep("5 millis"); }).pipe(Effect.timeout("3 seconds"));
    const settled = f.store.get(f.id)!;
    assert.equal(settled.state, "closed"); assert.equal(settled.acceptedArtifact, "artifact-v1");
    assert.deepEqual(settled.messages, messagesAtClose);
    assert.deepEqual(settled.background, {});
    assert.ok(joins > 0); assert.equal(f.sessions.ses_child.time.idle, undefined, "do not forge native timestamps");
    assert.equal(f.calls.creates, 0);
  }));
});

for (const blocker of ["join-timeout", "join-error", "newer-execution", "delivery-admission", "dispatch-admission", "new-cancellation-token"] as const) test(`post-closure cancellation native idle join cannot bypass ${blocker}`, async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.sessions.ses_child.time = { busy: DateTime.makeUnsafe(200) };
  f.store.change(f.id, "historical-closed-busy-obligation", w => {
    w!.state = "closed"; w!.acceptedArtifact = "historical"; w!.cancellations.ses_child = "pending:original";
    if (blocker === "delivery-admission") w!.background[admissionKey("message")] = { sessionID: "ses_child", kind: "delivery-admission" };
    if (blocker === "dispatch-admission") w!.background[admissionKey(f.d.id)] = { sessionID: "ses_root", kind: "native-admission:old-parent" };
    return w!;
  });
  let joins = 0;
  f.io.wait = () => Effect.suspend(() => {
    joins++;
    if (blocker === "join-timeout") return Effect.never;
    if (blocker === "join-error") return Effect.fail(new Error("Native idle inspection unavailable"));
    if (blocker === "newer-execution") f.sessions.ses_child.time.busy = DateTime.makeUnsafe(200 + joins);
    if (blocker === "new-cancellation-token") f.store.change(f.id, `rearmed:${joins}`, w => { w!.cancellations.ses_child = `pending:rearmed:${joins}`; return w!; });
    return Effect.void;
  });
  await f.run(() => Effect.gen(function* () {
    assert.ok(joins > 0, "exercise actual idle-inspection branch during closed recovery");
    assert.notEqual(f.store.get(f.id)!.cancellations.ses_child, "confirmed");
    assert.equal(f.store.get(f.id)!.state, "closed");
    assert.equal(f.sessions.ses_child.time.idle, undefined);
    assert.equal(f.calls.creates, 0); assert.equal(f.calls.synthetic, 0);
  }));
});

test("session index isolates unrelated corrupt projections and atomically indexes orphan observations", () => {
  const f = harness();
  try {
    f.store.change(f.id, "orphan", w => { w!.dispatches[f.d.id]!.observedSessions = ["ses_orphan"]; w!.cancellations.ses_orphan = "pending"; return w!; });
    assert.equal(f.store.forSession("ses_orphan")!.id, f.id);
    f.store.db.prepare("UPDATE workflows SET body=? WHERE id=?").run("corrupt JSON", f.id);
    assert.equal(f.store.forSession("ses_unrelated"), undefined);
    assert.throws(() => f.store.forSession("ses_root"), /Invalid Rings workflow.*matched session/);
    assert.throws(() => f.store.forSession("ses_orphan"), /Invalid Rings workflow.*matched session/);
  } finally { f.store.close(); }
});

test("a nonempty pre-index development layout is rejected before permissions or journal changes", () => {
  const path = join(mkdtempSync(join(tmpdir(), "rings-no-backfill-")), "old.sqlite");
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE contract(version INTEGER); INSERT INTO contract VALUES(1); CREATE TABLE workflows(id TEXT,body TEXT); INSERT INTO workflows VALUES('old','{}');"); db.close();
  chmodSync(path, 0o640);
  assert.throws(() => new Store(path), /Unsupported Rings store layout.*no migration/);
  assert.equal(statSync(path).mode & 0o777, 0o640);
  const check = new DatabaseSync(path, { readOnly: true });
  assert.equal((check.prepare("PRAGMA journal_mode").get() as any).journal_mode, "delete");
  assert.equal(check.prepare("SELECT name FROM sqlite_master WHERE name='session_index'").get(), undefined);
  check.close();
});

test("an interrupt receipt is not cancellation confirmation until native idle is observed", async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.sessions.ses_child.time = { busy: DateTime.makeUnsafe(200), idle: DateTime.makeUnsafe(100) };
  await f.run(() => Effect.gen(function* () {
    yield* f.command("rings-stop");
    assert.match(f.store.get(f.id)!.cancellations.ses_child!, /unconfirmed.*execution/);
    yield* f.command("rings-resume").pipe(Effect.exit);
    assert.equal(f.store.get(f.id)!.state, "stopped");
    f.sessions.ses_child.time.idle = DateTime.makeUnsafe(300);
    yield* Effect.gen(function* () { while (f.store.get(f.id)!.cancellations.ses_child !== "confirmed") yield* Effect.sleep("5 millis"); });
    assert.equal(f.calls.synthetic, 0); assert.equal(f.calls.creates, 0);
  }));
});

function assigned(role: "worker" | "owner" | "wizard" = "worker", pending = false) {
  const f = harness();
  f.store.change(f.id, "native-assignment", w => {
    w!.actors.assigned = { id: "assigned", role, parent: "gm", assignment: "assignment", ...pending ? {} : { sessionID: "ses_assigned" } };
    w!.assignments.assignment = { id: "assignment", actor: "assigned", owner: "gm", revision: 1, objective: "Bounded task", boundaries: "Read only", acceptance: "Report", dependencies: [], writes: [], state: pending ? "pending" : "running", evidence: [], changedAtSequence: w!.sequence + 1 };
    w!.dispatches.assigned = { id: "assigned", actor: "assigned", parent: "gm", revision: 1, generation: 0, text: "Work", state: pending ? "pending" : "started", ...pending ? {} : { sessionID: "ses_assigned", observedSessions: ["ses_assigned"] } };
    return w!;
  });
  return f;
}

for (const fence of ["none", "stop", "correction", "classification"] as const) test(`result after native progress but before admission return: ${fence}`, async () => {
  const f = assigned("worker", true);
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.sessions.ses_assigned = { id: "ses_assigned", parentID: "ses_child", agent: "rings-worker", location: { directory: "/fixture" }, metadata: {}, time: {} };
  await f.run(() => Effect.gen(function* () {
    f.io.native = (_, c) => Effect.gen(function* () {
      f.calls.creates++;
      yield* c.progress({ sessionID: "ses_assigned" });
      yield* f.tools.result.execute({ assignment: "assignment", report: "Legitimate result before native admission returns", evidence: [] }, { ...f.caller, sessionID: "ses_assigned", agent: "rings-worker", messageID: "msg_early_report", id: "call_early_report" });
      const during = f.store.get(f.id)!;
      assert.equal(during.dispatches.assigned!.state, "starting");
      assert.equal(during.assignments.assignment!.state, "reported");
      assert.equal(actorMode(during, "assigned"), "readonly");
      assert.equal(currentDispatch(during, during.dispatches.assigned!), false, "read-only reporting must not authorize a NEW admission");
      assert.equal(confirmedAdmission(during, during.dispatches.assigned!, "ses_child"), true);
      assert.equal(confirmedAdmission(during, during.dispatches.assigned!, "ses_root"), false, "settlement still requires its current registered parent");
      const missingIntent = structuredClone(during); delete missingIntent.background[admissionKey("assigned")];
      assert.equal(confirmedAdmission(missingIntent, missingIntent.dispatches.assigned!, "ses_child"), false, "settlement requires its in-flight admission intent");
      if (fence === "stop") yield* f.command("rings-stop");
      else if (fence === "correction") f.engine.correct(f.id, "early-result-correction", "human-2", "Material correction");
      else if (fence === "classification") f.engine.humanInput(f.id, "human-2", "Pending human classification");
      return { metadata: { sessionID: "ses_assigned" } };
    });
    yield* f.tools.continue.execute({}, { ...f.caller, sessionID: "ses_child", agent: "rings-game-master", id: "call_native_parent" });
    const settled = f.store.get(f.id)!;
    if (fence === "none") {
      assert.equal(settled.dispatches.assigned!.state, "started");
      assert.equal(settled.assignments.assignment!.state, "reported");
      assert.equal(settled.assignments.assignment!.report, "Legitimate result before native admission returns");
      assert.equal(actorMode(settled, "assigned"), "readonly");
      assert.deepEqual(settled.cancellations, {});
      assert.deepEqual(f.calls.interrupts, []);
    } else {
      assert.equal(settled.dispatches.assigned!.state, "uncertain");
      assert.ok(settled.cancellations.ses_assigned);
      assert.ok(f.calls.interrupts.includes("ses_assigned"));
    }
    assert.equal(settled.background[admissionKey("assigned")], undefined);
    assert.equal(f.calls.creates, 1);
  }));
});

for (const role of ["worker", "owner", "wizard"] as const) test(`post-admission ${role} failure blocks its unfinished assignment without replaying creation`, () => {
  const f = assigned(role);
  try {
    nativeOutcome(f.store, f.id, "ses_assigned", `failed-${role}`, "failed", "Provider rejected request");
    const w = f.store.get(f.id)!;
    assert.equal(w.assignments.assignment!.state, "blocked");
    assert.equal(w.dispatches.assigned!.state, "started");
    assert.match(w.dispatches.assigned!.error!, /after admission/);
    assert.equal(Object.values(w.messages).find(m => m.kind === "native-execution-failure")!.to, "gm");
  } finally { f.store.close(); }
});

test("silent native idle without a result is blocked, but legitimate owner waiting and background work are not", () => {
  for (const waiting of ["none", "children", "shell", "communication"] as const) {
    const f = assigned(waiting === "children" ? "owner" : "worker");
    try {
      if (waiting !== "none") f.store.change(f.id, `waiting-${waiting}`, w => {
        if (waiting === "children") {
          w!.actors.child = { id: "child", role: "worker", parent: "assigned", assignment: "child-assignment" };
          w!.assignments["child-assignment"] = { ...w!.assignments.assignment!, id: "child-assignment", actor: "child", owner: "assigned", state: "running" };
        } else if (waiting === "shell") w!.background.shell = { sessionID: "ses_assigned", kind: "shell" };
        return w!;
      });
      if (waiting === "communication") {
        f.engine.bind(f.id, f.d.id, "ses_child");
        f.engine.message(f.id, "ses_child", "waiting-message", "assigned", "Continue the discussion");
      }
      nativeOutcome(f.store, f.id, "ses_assigned", `idle-${waiting}`, "succeeded");
      assert.equal(f.store.get(f.id)!.assignments.assignment!.state, waiting === "none" ? "blocked" : "running");
    } finally { f.store.close(); }
  }
});

test("native reviewer failure is unavailable and GM failure notifies original Ash; reported work stays reported", () => {
  const f = assigned();
  try {
    f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
    f.engine.plan(f.id, "ses_child", "plan", "plan", "native-plan", "Review");
    const review = Object.values(f.store.get(f.id)!.reviews).find(r => r.perspective === "nenya")!;
    const d = Object.values(f.store.get(f.id)!.dispatches).find(d => d.actor === "nenya")!;
    f.engine.bind(f.id, d.id, "ses_reviewer"); f.engine.transitionDispatch(f.id, d.id, "started");
    f.engine.markNotified(f.id, "review-admitted", review.id);
    nativeOutcome(f.store, f.id, "ses_reviewer", "reviewer-failed", "failed", "Provider failure");
    assert.equal(f.store.get(f.id)!.reviews[review.id]!.state, "unavailable");
    nativeOutcome(f.store, f.id, "ses_child", "gm-failed", "failed", "Provider failure");
    assert.equal(Object.values(f.store.get(f.id)!.messages).find(m => m.to === "ash" && m.kind === "native-execution-failure")!.to, "ash");
    f.store.change(f.id, "reported", w => { w!.assignments.assignment!.state = "reported"; return w!; });
    nativeOutcome(f.store, f.id, "ses_assigned", "reported-completion", "succeeded");
    assert.equal(f.store.get(f.id)!.assignments.assignment!.state, "reported");
    assert.equal(f.store.get(f.id)!.state, "active");
  } finally { f.store.close(); }
});

test("a verified admission receipt arriving after reviewer execution failure does not reopen participation", async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "plan", "plan", "failure-before-receipt", "Review");
  await f.run(() => Effect.gen(function* () {
    const clocks = new Map<string, { notifiedAt?: number; due: number; missingReason?: string }>();
    f.io.native = (input, c) => Effect.gen(function* () {
      const sid = `ses_${input.agent}`;
      f.sessions[sid] = { id: sid, parentID: "ses_child", agent: input.agent, location: { directory: "/fixture" }, metadata: {}, time: {} };
      yield* c.progress({ sessionID: sid });
      nativeOutcome(f.store, f.id, sid, `early-failure:${sid}`, "failed", "Provider failed before sender receipt");
      const failed = Object.values(f.store.get(f.id)!.reviews).find(r => r.perspective === input.agent.slice(6))!;
      clocks.set(failed.id, { notifiedAt: failed.notifiedAt, due: failed.due, missingReason: failed.missingReason });
      return { metadata: { sessionID: sid } };
    });
    yield* f.tools.continue.execute({}, { ...f.caller, sessionID: "ses_child", agent: "rings-game-master", id: "call_reviews" });
    const w = f.store.get(f.id)!;
    for (const r of Object.values(w.reviews)) {
      assert.equal(r.state, "unavailable");
      assert.deepEqual({ notifiedAt: r.notifiedAt, due: r.due, missingReason: r.missingReason }, clocks.get(r.id), "late receipt preserves the failed opportunity and its original clock atomically");
    }
    assert.ok(Object.values(w.dispatches).every(d => d.state === "started"));
    assert.deepEqual(w.cancellations, {});
  }));
});

for (const proof of ["origin", "sdk-receipt"] as const) for (const action of ["attach", "terminate"] as const) test(`reload fences a known uncertain GM and human ${action} cleans abandoned admission using ${proof}`, async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child");
  f.store.change(f.id, "lost-settlement", w => {
    w!.dispatches[f.d.id]!.state = "starting";
    w!.background[admissionKey(f.d.id)] = { sessionID: "ses_root", kind: proof === "origin" ? "native-admission:msg_origin" : "native-admission" };
    return w!;
  });
  f.histories.ses_child = [{ id: "msg_child", type: "user", text: `[Rings dispatch ${f.d.id}; actor gm; objective 1]` }];
  f.histories.ses_root = [{ id: "msg_origin", type: "assistant", content: [{ type: "tool", state: { status: "completed", content: [{ type: "text", text: '{"actors":[{"sessionID":"ses_child"}]}' }], ...(proof === "sdk-receipt" ? { metadata: { toolCalls: [{ tool: "rings.start", status: "completed" }] } } : {}) } }] }];
  await f.run(() => Effect.gen(function* () {
    assert.equal(f.store.get(f.id)!.dispatches[f.d.id]!.state, "uncertain");
    assert.equal(actorMode(f.store.get(f.id)!, "gm"), "fenced");
    assert.ok(f.store.get(f.id)!.cancellations.ses_child);
    const context = yield* f.hooks.context({ sessionID: "ses_child", agent: "rings-game-master", tools: {}, system: [] }).pipe(Effect.exit);
    assert.ok(Exit.isFailure(context));
    yield* f.command("rings-stop");
    yield* f.command("rings-reconcile", JSON.stringify({ dispatch: f.d.id, session: "ses_child", action }));
    assert.equal(f.store.get(f.id)!.background[admissionKey(f.d.id)], undefined);
    assert.equal(f.store.get(f.id)!.cancellations.ses_child, "confirmed");
    yield* f.command("rings-resume");
    assert.equal(f.store.get(f.id)!.state, "active");
    assert.equal(f.calls.creates, 0);
  }));
});

test("idle child alone never clears an unknown previous host admission", async () => {
  const f = harness(); f.engine.bind(f.id, f.d.id, "ses_child");
  f.store.change(f.id, "unknown-previous-host", w => { w!.dispatches[f.d.id]!.state = "starting"; w!.background[admissionKey(f.d.id)] = { sessionID: "ses_root", kind: "native-admission:msg_missing" }; return w!; });
  f.histories.ses_child = [{ id: "msg_child", type: "user", text: `[Rings dispatch ${f.d.id}; actor gm; objective 1]` }];
  await f.run(() => Effect.gen(function* () {
    yield* f.command("rings-stop");
    const outcome = yield* f.command("rings-reconcile", JSON.stringify({ dispatch: f.d.id, session: "ses_child", action: "attach" })).pipe(Effect.exit);
    assert.ok(Exit.isFailure(outcome));
    assert.ok(f.store.get(f.id)!.background[admissionKey(f.d.id)]);
    yield* f.command("rings-resume").pipe(Effect.exit);
    assert.equal(f.store.get(f.id)!.state, "stopped");
    assert.equal(f.calls.creates, 0);
  }));
});

for (const receipt of [false, true]) test(`human old-generation SENDING reconciliation ${receipt ? "uses an exact positive receipt without replay" : "refuses an absent receipt"}`, async () => {
  const f = harness(); f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.message(f.id, "ses_root", "message", "gm", "Old delivery");
  const m = Object.values(f.store.get(f.id)!.messages)[0]!;
  f.store.change(f.id, "crash-during-delivery", w => { w!.messages[m.id]!.state = "sending"; w!.background[admissionKey(m.id)] = { sessionID: "ses_child", kind: "delivery-admission" }; return w!; });
  f.engine.stop(f.id, "stop");
  if (receipt) f.histories.ses_child = [{ id: m.nativeID, type: "synthetic", text: nativeEnvelopeText(m) }];
  await f.run(() => Effect.gen(function* () {
    const outcome = yield* f.command("rings-reconcile", JSON.stringify({ action: "delivery", message: m.id })).pipe(Effect.exit);
    if (!receipt) {
      assert.ok(Exit.isFailure(outcome));
      assert.equal(f.store.get(f.id)!.messages[m.id]!.state, "sending");
      assert.ok(f.store.get(f.id)!.background[admissionKey(m.id)]);
    } else {
      assert.ok(Exit.isSuccess(outcome));
      assert.equal(f.store.get(f.id)!.messages[m.id]!.state, "delivered");
      assert.equal(f.store.get(f.id)!.cancellations.ses_child, "confirmed");
      yield* f.command("rings-resume");
      assert.equal(f.store.get(f.id)!.state, "active");
      assert.equal(f.calls.synthetic, 1, "only the newly authorized resume notice is delivered");
    }
    assert.equal(f.calls.creates, 0);
  }));
});

test("stopped original Ash can classify/status directly but execute/shell/edit/MCP are denied", async () => {
  const f = harness();
  await f.run(() => Effect.gen(function* () {
    yield* f.command("rings-stop");
    f.store.change(f.id, "verified-native-status-source", w => {
      const boundary = w!.rootStatus!.boundary!; const epoch = w!.rootStatus!.epoch;
      reduceHumanNative(w!, epoch, { kind: "enqueue", item: "synthetic", source: boundary.nativeID, text: stopBoundaryText(w!.id, w!.generation), sessionID: "ses_root", aggregateID: "ses_root", sequence: 10 });
      reduceHumanNative(w!, epoch, { kind: "enqueue", item: "user", source: "msg_status_question", text: "What is happening? Do not resume.", sessionID: "ses_root", aggregateID: "ses_root", sequence: 11 });
      return w!;
    });
    const event = { sessionID: "ses_root", agent: "ash-nazg", tools: Object.fromEntries(["read", "grep", "glob", "rings_control", "execute", "write", "shell", "mcp_write"].map(x => [x, {}])), system: [] };
    yield* f.hooks.context(event);
    assert.deepEqual(Object.keys(event.tools).sort(), ["glob", "grep", "read", "rings_control"]);
    for (const tool of ["execute", "write", "shell", "mcp_write"]) assert.ok(Exit.isFailure(yield* f.hooks["execute.before"]({ ...f.caller, tool }).pipe(Effect.exit)));
    const permission = { sessionID: "ses_root", agent: "ash-nazg", action: "edit", resources: ["x"], effect: "allow" };
    yield* f.hooks["permission.evaluate"](permission); assert.equal(permission.effect, "deny");
    yield* f.invoke("control", { action: "status" });
    yield* f.invoke("control", { action: "classify", source: "msg_status_question", effect: "conversation", affected: [] });
    assert.equal(f.store.get(f.id)!.state, "stopped");
    assert.equal(f.calls.creates, 0); assert.equal(f.calls.synthetic, 0);
  }));
});

test("reported native authority is read-only through quiescence/acceptance and explicit rework restores it", async () => {
  const f = assigned(); f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.sessions.ses_assigned = { id: "ses_assigned", agent: "rings-worker", location: { directory: "/fixture" }, metadata: {}, time: { busy: DateTime.makeUnsafe(200), idle: DateTime.makeUnsafe(100) } };
  f.engine.evidence(f.id, "ses_assigned", "pass", { artifact: "a", identity: "v1", method: "check", result: "pass", behavior: "verified", limits: "fixture" });
  const eid = Object.keys(f.store.get(f.id)!.evidence)[0]!;
  f.engine.result(f.id, "ses_assigned", "report", "assignment", "Result", [eid]);
  await f.run(() => Effect.gen(function* () {
    const worker = { ...f.caller, sessionID: "ses_assigned", agent: "rings-worker" };
    assert.equal(actorMode(f.store.get(f.id)!, "assigned"), "readonly");
    for (const tool of ["execute", "shell", "write", "mcp_write"]) assert.ok(Exit.isFailure(yield* f.hooks["execute.before"]({ ...worker, tool }).pipe(Effect.exit)));
    const attempt = yield* f.tools.accept_assignment.execute({ assignment: "assignment" }, { ...f.caller, sessionID: "ses_child", agent: "rings-game-master" }).pipe(Effect.exit);
    assert.ok(Exit.isFailure(attempt)); assert.equal(f.store.get(f.id)!.assignments.assignment!.state, "reported");
    f.sessions.ses_assigned.time.idle = DateTime.makeUnsafe(300);
    f.engine.rework(f.id, "ses_child", "rework", "assignment", "Explicit rework");
    assert.equal(actorMode(f.store.get(f.id)!, "assigned"), "active");
    yield* f.hooks["execute.before"]({ ...worker, tool: "shell" });
  }));
});

test("positive persisted dispatch/envelope receipts repair a missed notification once without native I/O", async () => {
  const f = harness({ reviewWindow: 4000 });
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "plan", "plan", "receipt-plan", "Review");
  const d = Object.values(f.store.get(f.id)!.dispatches).find(d => d.actor === "nenya")!;
  f.engine.bind(f.id, d.id, "ses_nenya"); f.engine.transitionDispatch(f.id, d.id, "started");
  f.engine.plan(f.id, "ses_child", "change", "change", "receipt-change", "Review changed artifact");
  const m = Object.values(f.store.get(f.id)!.messages).find(m => m.to === "nenya" && m.kind === "review")!;
  f.store.change(f.id, "positive-receipt-before-clock-crash", w => { w!.messages[m.id]!.state = "delivered"; return w!; });
  await f.run(() => Effect.gen(function* () {
    const w = f.store.get(f.id)!; const first = w.reviews[d.reference!]!; const second = w.reviews[m.reference!]!;
    assert.ok(first.notifiedAt && second.notifiedAt);
    assert.equal(first.due - first.notifiedAt!, 4000); assert.equal(second.due - second.notifiedAt!, 4000);
    const notifiedAt = second.notifiedAt;
    yield* Effect.sleep("1100 millis");
    assert.equal(f.store.get(f.id)!.reviews[m.reference!]!.notifiedAt, notifiedAt);
    assert.equal(f.calls.creates, 0); assert.equal(f.calls.synthetic, 0);
  }));
});

test("reload fences a bound uncertain reviewer at context, tool and permission boundaries", async () => {
  const f = harness(); f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "plan", "plan", "uncertain-reviewer", "Review");
  const d = Object.values(f.store.get(f.id)!.dispatches).find(d => d.actor === "nenya")!;
  f.engine.bind(f.id, d.id, "ses_nenya");
  f.sessions.ses_nenya = { id: "ses_nenya", agent: "rings-nenya", location: { directory: "/fixture" }, metadata: {}, time: {} };
  f.store.change(f.id, "lost-reviewer-admission-outcome", w => { w!.dispatches[d.id]!.state = "starting"; return w!; });
  await f.run(() => Effect.gen(function* () {
    assert.equal(f.store.get(f.id)!.dispatches[d.id]!.state, "uncertain");
    assert.equal(f.store.get(f.id)!.cancellations.ses_nenya, "confirmed");
    assert.equal(actorMode(f.store.get(f.id)!, "nenya"), "fenced", "uncertainty remains a fence even after idle cancellation confirmation");
    const actor = { ...f.caller, sessionID: "ses_nenya", agent: "rings-nenya" };
    assert.ok(Exit.isFailure(yield* f.hooks.context({ ...actor, tools: {}, system: [] }).pipe(Effect.exit)));
    assert.ok(Exit.isFailure(yield* f.hooks["execute.before"]({ ...actor, tool: "read" }).pipe(Effect.exit)));
    const permission = { ...actor, action: "read", resources: ["x"], effect: "allow" };
    yield* f.hooks["permission.evaluate"](permission); assert.equal(permission.effect, "deny");
    assert.equal(f.calls.creates, 0);
  }));
});

test("receipt recovery forwards an old disposition reference unchanged and cannot clock its replacement", async () => {
  const f = harness(); f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "plan", "plan", "proposal-receipt", "Review");
  const r = Object.values(f.store.get(f.id)!.reviews).find(r => r.perspective === "nenya")!;
  const d = Object.values(f.store.get(f.id)!.dispatches).find(d => d.actor === "nenya")!;
  f.engine.bind(f.id, d.id, "ses_nenya"); f.engine.transitionDispatch(f.id, d.id, "started");
  f.engine.reviewResult(f.id, "ses_nenya", "review", r.id, "Concern", { property: "correctness", claim: "A bounded concern", evidence: [], resolution: "Verify", reopen: "New evidence" });
  const cid = f.store.get(f.id)!.reviews[r.id]!.concern!;
  f.engine.dispose(f.id, "ses_child", "proposal-one", cid, "tradeoff", "Initial rationale");
  f.engine.dispose(f.id, "ses_child", "proposal-two", cid, "tradeoff", "Replacement rationale");
  f.store.change(f.id, "positive-old-proposal-receipt", w => {
    for (const m of Object.values(w!.messages)) if (m.kind === "disposition") m.state = m.reference === `proposal:${cid}:1` ? "delivered" : "cancelled";
    return w!;
  });
  await f.run(() => Effect.gen(function* () {
    const concern = f.store.get(f.id)!.concerns[cid]!;
    assert.equal(concern.dispositionVersion, 2);
    assert.equal(concern.notifiedAt, undefined); assert.equal(concern.responseDue, undefined);
    assert.equal(f.calls.creates, 0);
  }));
});


test("concern evidence guidance survives projection; citations still fail atomically and real stored IDs succeed", async () => {
  const f = harness();
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.engine.plan(f.id, "ses_child", "plan-evidence-contract", "plan", "source-v1", "Inspect the source and report actual concerns");
  const d = Object.values(f.store.get(f.id)!.dispatches).find(d => d.actor === "nenya")!;
  f.engine.bind(f.id, d.id, "ses_nenya"); f.engine.transitionDispatch(f.id, d.id, "started");
  f.sessions.ses_nenya = { id: "ses_nenya", agent: "rings-nenya", location: { directory: "/fixture" }, metadata: {}, time: {} };
  await f.run(() => Effect.gen(function* () {
    const findEvidence = (value: any): any => {
      if (!value || typeof value !== "object") return undefined;
      if (value.properties?.evidence) return value.properties.evidence;
      for (const child of Object.values(value)) { const found = findEvidence(child); if (found) return found; }
    };
    for (const codemode of [false, true]) {
      const field = findEvidence(NativeToolRuntime.definition(f.tools.review_result, codemode).inputSchema);
      assert.equal(field.type, "array"); assert.equal(field.items.type, "string");
      assert.match(field.description, /existing evidence IDs.*rings\.evidence/i);
      assert.match(field.description, /not file paths, line citations, or invented IDs/i);
      assert.match(field.description, /source citations.*response\/claim/i);
      assert.match(field.description, /perform and record the actual check.*existing permissions/i);
      assert.match(field.description, /do not coerce.*auto-empty.*suppress true concerns/i);
    }
    const review = Object.values(f.store.get(f.id)!.reviews).find(r => r.perspective === "nenya")!;
    const concern = { property: "correctness", claim: "The source claim exceeds the observation", evidence: ["source.md:1-3"], resolution: "Narrow the claim or verify it", reopen: "New observations" };
    const input = { review: review.id, response: "Inspected source.md:1-3; a material concern", concern };
    const parsed = yield* Effect.promise(async () => f.tools.review_result.input["~standard"].validate(input));
    assert.deepEqual(parsed, { value: input }, "annotation neither rewrites citations nor changes the input shape");
    const invalidType = yield* Effect.promise(async () => f.tools.review_result.input["~standard"].validate({ ...input, concern: { ...concern, evidence: "source.md:1-3" } }));
    assert.ok(invalidType.issues?.length, "array contract is not coerced");
    const caller = { ...f.caller, sessionID: "ses_nenya", agent: "rings-nenya" };
    const before = f.store.get(f.id)!; const events = f.store.events(f.id).length;
    const rejected = yield* f.tools.review_result.execute(input, { ...caller, id: "call_bad_evidence" }).pipe(Effect.exit);
    assert.ok(Exit.isFailure(rejected)); assert.match(String(Cause.squash(rejected.cause)), /Unknown concern evidence source\.md:1-3/);
    assert.deepEqual(f.store.get(f.id), before); assert.equal(f.store.events(f.id).length, events);
    const receipt = yield* f.tools.evidence.execute({ artifact: "source.md", identity: "source-v1", method: "Direct source inspection", result: "pass", behavior: "Observed the claim and its bounded supporting observation", limits: "Source snapshot only" }, { ...caller, id: "call_actual_check" });
    const evidenceID = JSON.parse(receipt.content).evidenceID;
    assert.ok(f.store.get(f.id)!.evidence[evidenceID]);
    yield* f.tools.review_result.execute({ ...input, concern: { ...concern, evidence: [evidenceID] } }, { ...caller, id: "call_valid_evidence" });
    const current = f.store.get(f.id)!; const stored = current.concerns[current.reviews[review.id]!.concern!]!;
    assert.deepEqual(stored.evidence, [evidenceID]); assert.equal(stored.disposition, "unresolved");
    assert.equal(Object.keys(current.reviews).length, 3, "all Three plan opportunities survive the input correction");
  }));
});

test("reporting installs a prospective notice while reported/accepted authority and human denials stay fenced", async () => {
  const f = assigned("wizard");
  f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
  f.sessions.ses_assigned = { id: "ses_assigned", agent: "rings-wizard", location: { directory: "/fixture" }, metadata: {}, time: {} };
  await f.run(() => Effect.gen(function* () {
    const caller = { ...f.caller, sessionID: "ses_assigned", agent: "rings-wizard" };
    const context = () => ({ sessionID: "ses_assigned", agent: "rings-wizard", tools: Object.fromEntries(["read", "grep", "glob", "rings_control", "execute", "shell", "edit", "mcp_write"].map(name => [name, {}])), system: [] as { type: string; text: string }[] });
    const active = context(); yield* f.hooks.context(active);
    assert.ok(active.tools.execute); assert.ok(!active.system.some(p => /This turn is read-only/i.test(p.text)));
    const humanDenial = { ...caller, action: "read", resources: ["private-source"], effect: "deny" };
    yield* f.hooks["permission.evaluate"](humanDenial); assert.equal(humanDenial.effect, "deny");
    const proof = yield* f.tools.evidence.execute({ artifact: "source", identity: "v1", method: "Read source", result: "pass", behavior: "Observed bounded fact", limits: "Snapshot" }, { ...caller, id: "call_before_report" });
    const evidenceID = JSON.parse(proof.content).evidenceID;
    yield* f.tools.result.execute({ assignment: "assignment", report: "Bounded source finding", evidence: [evidenceID] }, { ...caller, id: "call_report_result" });
    for (const state of ["reported", "accepted"] as const) {
      if (state === "accepted") f.engine.acceptAssignment(f.id, "ses_child", "accept-reported", "assignment");
      assert.equal(f.store.get(f.id)!.assignments.assignment!.state, state);
      const event = context(); yield* f.hooks.context(event);
      assert.deepEqual(Object.keys(event.tools).sort(), ["glob", "grep", "read", "rings_control"]);
      const notice = event.system.find(p => /This turn is read-only/i.test(p.text))!.text;
      assert.match(notice, /reported\/accepted.*CURRENT and subsequent turns/i);
      assert.match(notice, /notice alone does not establish an earlier breach/i);
      assert.match(notice, /contemporaneous human\/native permissions, context, and receipts/i);
      assert.match(notice, /receipts never override human restrictions/i);
      assert.match(notice, /not assert past permission without that context.*specific denials or genuine uncertainty/i);
      for (const tool of ["execute", "shell", "edit", "mcp_write"]) assert.ok(Exit.isFailure(yield* f.hooks["execute.before"]({ ...caller, tool }).pipe(Effect.exit)));
      const permission = { ...caller, action: "edit", resources: ["source"], effect: "allow" };
      yield* f.hooks["permission.evaluate"](permission); assert.equal(permission.effect, "deny");
      assert.ok(f.store.get(f.id)!.evidence[evidenceID], "a later fence does not erase the earlier successful check");
    }
    assert.equal(f.calls.creates, 0, "the harness invokes no native model task");
  }));
});

for (const command of ["rings-recover", "rings-upgrade", "rings-goal-reconcile"] as const) {
  const setup = () => {
    const f = harness();
    f.engine.bind(f.id, f.d.id, "ses_child"); f.engine.transitionDispatch(f.id, f.d.id, "started");
    f.engine.message(f.id, "ses_root", "human-boundary-message", "gm", "Controlled private boundary observation");
    if (command === "rings-goal-reconcile") f.engine.goalWait(f.id, "ses_child", "human-boundary-wait", { action: "wait", requirement: "objective", kind: "unknown", owner: "fixture operator", condition: "Exact native effects verified settled", reason: "Private unknown-effect fixture" });
    f.store.change(f.id, "human-boundary-fixture", w => {
      for (const d of Object.values(w!.dispatches)) d.state = "cancelled";
      for (const m of Object.values(w!.messages)) m.state = "cancelled";
      w!.state = command === "rings-recover" ? "closed" : "stopped";
      if (command !== "rings-goal-reconcile") delete w!.goal;
      if (command === "rings-recover") w!.acceptedArtifact = "historical-blocked-report";
      if (command === "rings-upgrade") delete w!.coordination;
      return w!;
    });
    // Controlled old-writer contract: the human guard's own admission lease must
    // not defeat the existing upgrade refusal for outstanding store leases.
    f.store.db.prepare("UPDATE contract SET version=1").run();
    return f;
  };
  const input = command === "rings-goal-reconcile" ? JSON.stringify({ requirement: "objective", reason: "Explicit operator verified native effects; no replay or resume" }) : "Explicit original-human recovery; retain history and leave stopped";

  for (const stale of [false, true]) test(`${command}: ${stale ? "positive join of stale busy" : "idle"} old-epoch human recovery preserves Stop, orphan observations and history`, async () => {
    const f = setup(); const joined: string[] = [];
    await f.run(() => Effect.gen(function* () {
      f.store.change(f.id, "human-boundary-known-orphan", w => {
        w!.dispatches[f.d.id]!.observedSessions!.push("ses_duplicate");
        w!.cancellations.ses_duplicate = "confirmed"; return w!;
      });
      if (stale) for (const sid of ["ses_child", "ses_duplicate"]) f.sessions[sid].time = { busy: DateTime.makeUnsafe(200), idle: DateTime.makeUnsafe(100) };
      const nativeTimes = () => ["ses_child", "ses_duplicate"].map(sid => Object.fromEntries(Object.entries(f.sessions[sid].time).map(([key, value]) => [key, DateTime.toEpochMillis(value as DateTime.Utc)])));
      const times = nativeTimes();
      f.io.wait = i => Effect.sync(() => { joined.push(i.sessionID); });
      const before = f.store.get(f.id)!, events = f.store.events(f.id);
      yield* f.command(command, input);
      const after = f.store.get(f.id)!;
      assert.equal(after.state, "stopped");
      assert.deepEqual(after.actors, before.actors);
      assert.deepEqual(after.humanInputs, before.humanInputs);
      assert.deepEqual(after.objectives.slice(0, before.objectives.length), before.objectives);
      assert.deepEqual(f.store.events(f.id).slice(0, events.length), events);
      assert.deepEqual(f.store.replay(f.id), after);
      assert.deepEqual(nativeTimes(), times, "never forge native idle or busy timestamps");
      assert.deepEqual(joined.sort(), stale ? ["ses_child", "ses_duplicate"] : []);
      assert.equal(f.store.leased(f.id, Date.now()), false);
      if (command === "rings-recover") assert.equal(after.goal!.closures[0]!.artifact, "historical-blocked-report");
      else if (command === "rings-upgrade") assert.ok(after.goal && after.coordination);
      else assert.equal(after.goal!.waits.objective, undefined);
      assert.equal(f.store.writerEpoch(), command === "rings-goal-reconcile" ? 1 : 2);
      assert.equal(f.calls.creates, 0); assert.equal(f.calls.synthetic, 0);
    }));
  });

  for (const blocker of ["join-timeout", "join-error", "newer-execution", "workflow-changed", "lease-replaced", "release-workflow-change", "release-admission", "admission-busy", "background", "cancellation", "pending", "starting", "uncertain", "sending", "wrong-root", "active"] as const)
    test(`${command}: human native quiescence cannot bypass ${blocker}`, async () => {
      const f = setup(); let joins = 0;
      await f.run(() => Effect.gen(function* () {
        f.sessions.ses_child.time = { busy: DateTime.makeUnsafe(200), idle: DateTime.makeUnsafe(100) };
        if (["background", "cancellation", "pending", "starting", "uncertain", "sending", "active"].includes(blocker)) f.store.change(f.id, `human-boundary-${blocker}`, w => {
          if (blocker === "background") w!.background.job = { sessionID: "ses_child", kind: "shell" };
          else if (blocker === "cancellation") w!.cancellations.ses_child = "pending:fixture";
          else if (blocker === "sending") Object.values(w!.messages)[0]!.state = "sending";
          else if (blocker === "active") w!.state = "active";
          else w!.dispatches[f.d.id]!.state = blocker as "pending" | "starting" | "uncertain";
          return w!;
        });
        if (blocker === "admission-busy") assert.equal(f.store.acquire(f.id, "competing-human-guard", Date.now(), 60000), true);
        f.io.wait = () => Effect.suspend(() => {
          joins++;
          if (blocker === "join-timeout") return Effect.never;
          if (blocker === "join-error") return Effect.fail(new Error("Native coordinator join unavailable"));
          if (blocker === "newer-execution") f.sessions.ses_child.time.busy = DateTime.makeUnsafe(200 + joins);
          if (blocker === "workflow-changed") f.store.change(f.id, "external-change-during-human-join", w => w!);
          if (blocker === "lease-replaced") f.store.db.prepare("UPDATE leases SET owner=? WHERE workflow=?").run("competing-human-guard", f.id);
          return Effect.void;
        });
        const originalRelease = Store.prototype.release;
        if (blocker === "release-workflow-change" || blocker === "release-admission") Store.prototype.release = function(id, token) {
          originalRelease.call(this, id, token);
          if (id !== f.id || token === "competing-human-guard") return;
          if (blocker === "release-workflow-change") f.store.change(f.id, "external-change-after-human-join", w => w!);
          else assert.equal(f.store.acquire(f.id, "competing-human-guard", Date.now(), 60000), true);
        };
        const before = f.store.get(f.id)!, history = f.store.events(f.id);
        try {
          const outcome = yield* (blocker === "wrong-root" ? f.command(command, input, "ses_child") : f.command(command, input)).pipe(Effect.exit);
          assert.ok(Exit.isFailure(outcome), blocker);
          const after = f.store.get(f.id)!;
          assert.equal(after.state, before.state);
          assert.deepEqual(after.goal, before.goal);
          assert.deepEqual(after.coordination, before.coordination);
          assert.deepEqual(after.objectives, before.objectives);
          assert.deepEqual(after.actors, before.actors);
          assert.deepEqual(f.store.events(f.id).slice(0, history.length), history);
          assert.equal(after.sequence, before.sequence + (["workflow-changed", "release-workflow-change"].includes(blocker) ? 1 : 0));
          assert.equal(f.store.writerEpoch(), 1, "refused recovery must not upgrade the writer contract");
          assert.equal(DateTime.toEpochMillis(f.sessions.ses_child.time.idle), 100);
          assert.equal(f.calls.creates, 0); assert.equal(f.calls.synthetic, 0);
          if (["join-timeout", "join-error", "newer-execution", "workflow-changed", "lease-replaced", "release-workflow-change", "release-admission"].includes(blocker)) assert.equal(joins, 1);
          else assert.equal(joins, 0);
        } finally { Store.prototype.release = originalRelease; f.store.release(f.id, "competing-human-guard"); }
      }));
    });
}
