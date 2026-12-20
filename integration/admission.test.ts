import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Cause, Deferred, Effect, Exit, Schema, Stream, type Scope } from "effect";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import { Agent, Plugin } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { SessionMessage } from "@opencode/schema/session-message";
import { Session } from "@opencode/schema/session";
import { fixture, ownerAgent, roleModel, response } from "./fixture.js";

for (const lostReceipt of [false, true]) {
  test(`native synthetic stable ID executes once after ${lostReceipt ? "accepted delivery loses sender receipt" : "duplicate pending submission"}`, { timeout: 30000 }, async () => {
    let send!: (id: SessionMessage.ID, resume: boolean) => Effect.Effect<unknown, unknown>;
    let targetID!: Session.ID; let requests = 0; let taskExecutions = 0; let contexts = 0;
    const busy = Deferred.makeUnsafe<void>(), release = Deferred.makeUnsafe<void>();
    const key = "admission-task-stable";
    const probe = Plugin.define({ id: `admission-synthetic-${lostReceipt}`, effect: ctx => Effect.gen(function* () {
      send = (id, resume) => ctx.session.synthetic({ sessionID: targetID, id, text: key, metadata: { admissionContract: true }, delivery: "queue", resume });
      yield* ctx.session.hook("context", event => Effect.sync(() => { if (event.sessionID === targetID) contexts++; }));
      yield* ctx.tool.transform(editor => editor.add({ name: "admission_task", description: "Count a real native tool execution.", input: Schema.Struct({}), execute: () => Effect.sync(() => {
        taskExecutions++; return { content: "Task executed" };
      }) }));
    }) });
    const f = await fixture(async body => {
      requests++;
      if (!lostReceipt && requests === 1) {
        Effect.runSync(Deferred.succeed(busy, undefined));
        await Effect.runPromise(Deferred.await(release));
      }
      if (!JSON.stringify(body.input).includes(key)) return response(requests);
      // Every newly admitted model turn attempts work. No ID seen-set in the
      // model or tool can hide a duplicate native delivery/execution.
      const last = body.input?.at(-1);
      if (last?.type === "function_call_output") return response(requests);
      return response(requests, { name: "admission_task", arguments: {} });
    }, { plugins: [probe] });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      targetID = root.id;
      yield* host.session.prompt({ sessionID: root.id, text: "Initialize the inspection plugin without work." });
      if (lostReceipt) yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      else yield* Deferred.await(busy).pipe(Effect.timeout("5 seconds"));
      assert.equal(typeof send, "function", "real plugin context initialized");
      const stableID = SessionMessage.ID.create(); const differentID = SessionMessage.ID.create();
      if (lostReceipt) {
        const lost = yield* Effect.exit(send(stableID, true).pipe(Effect.andThen(Effect.fail(new Error("sender receipt lost after native acceptance")))));
        assert.equal(lost._tag, "Failure");
        yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
        assert.equal(taskExecutions, 1, "first submission was actually executed before retry");
      } else yield* send(stableID, true);
      yield* send(stableID, true);
      if (!lostReceipt) {
        // Both submissions are genuinely pending behind a held native turn.
        // 2.6.5 retains wake authority from FIRST admission; changing a prior
        // resume:false receipt is no longer an implicit resume operation.
        assert.equal(taskExecutions, 0, "pending duplicate must not execute through the native gate");
        yield* Deferred.succeed(release, undefined);
      }
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(taskExecutions, 1, "same native ID must not execute work twice");
      let messages = yield* ctxMessages();
      assert.equal(messages.filter((m: SessionMessage.Info) => m.id === stableID && m.type === "synthetic").length, 1);
      // Distinct native IDs with IDENTICAL payloads must remain distinct work.
      yield* send(differentID, true);
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(taskExecutions, 2, "different ID must not be deduplicated by text");
      messages = yield* ctxMessages();
      assert.equal(messages.filter((m: SessionMessage.Info) => m.type === "synthetic" && m.text === key).length, 2);
      assert.ok(contexts >= 4, `context hook must run for each model step, saw ${contexts}`);
      console.log(JSON.stringify({ contract: "native-synthetic-admission", lostReceipt, stableID, differentID, nativeMessages: 2, taskExecutions, requests, contexts }));
      function ctxMessages() { return host.session.context({ sessionID: root.id }); }
    }).pipe(Effect.ensuring(Deferred.succeed(release, undefined)))));
  });
}


test("native busy steer is a continuation, idle interrupt is a no-op, and execution start is observable", { timeout: 30000 }, async () => {
  const busy = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>(); const ready = Deferred.makeUnsafe<void>();
  const settled = [Deferred.makeUnsafe<void>(), Deferred.makeUnsafe<void>()];
  let requests = 0; let contexts = 0; let aborted = false; let released = false; let targetID!: Session.ID; let synthetic!: () => Effect.Effect<unknown, unknown>;
  const events: string[] = [];
  const probe = Plugin.define({ id: "admission-native-execution-events", effect: ctx => Effect.gen(function* () {
    synthetic = () => ctx.session.synthetic({ sessionID: targetID, id: SessionMessage.ID.create(), text: "steered-admission-message", delivery: "steer", resume: true });
    yield* ctx.session.hook("context", event => Effect.sync(() => { if (event.sessionID === targetID) contexts++; }));
  }) });
  const f = await fixture(async (body, request) => {
    requests++;
    if (requests === 1) {
      request.signal.addEventListener("abort", () => { if (!released) aborted = true; }, { once: true });
      Effect.runSync(Deferred.succeed(busy, undefined));
      await Effect.runPromise(Deferred.await(release));
    }
    if (requests === 2) assert.match(JSON.stringify(body.input), /steered-admission-message/);
    return response(requests);
  }, { plugins: [probe] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host; let completions = 0;
    yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
      if (event.type === "server.connected") { yield* Deferred.succeed(ready, undefined); return; }
      if ("sessionID" in event.data && event.data.sessionID === targetID && event.type.startsWith("session.execution.")) {
        events.push(event.type);
        if (event.type === "session.execution.succeeded" && completions < settled.length) yield* Deferred.succeed(settled[completions++]!, undefined);
      }
    })), Effect.forkScoped);
    yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    targetID = root.id;
    try {
      yield* host.session.prompt({ sessionID: root.id, text: "Hold the first native model request." });
      yield* Deferred.await(busy).pipe(Effect.timeout("5 seconds"));
      yield* synthetic();
      released = true;
      yield* Deferred.succeed(release, undefined);
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(settled[0]!).pipe(Effect.timeout("5 seconds"));
      assert.equal(requests, 2); assert.equal(contexts, 2); assert.equal(aborted, false);
      assert.deepEqual(events, ["session.execution.started", "session.execution.succeeded"]);
      // An idle interrupt succeeds at the API boundary but must not fabricate
      // an interrupted execution. A later real turn supplies an event barrier.
      yield* host.session.interrupt({ sessionID: root.id, resume: false });
      yield* host.session.prompt({ sessionID: root.id, text: "Event barrier after idle interruption." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(settled[1]!).pipe(Effect.timeout("5 seconds"));
      assert.deepEqual(events, ["session.execution.started", "session.execution.succeeded", "session.execution.started", "session.execution.succeeded"]);
      console.log(JSON.stringify({ contract: "native-steer-idle-interrupt", requests, contexts, aborted, events }));
    } finally { yield* Deferred.succeed(release, undefined); }
  })));
});


test("native busy interrupt returns before blocked cleanup reaches idle", { timeout: 30000 }, async () => {
  const entered = Deferred.makeUnsafe<void>(); const cleanup = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>();
  let sent = false; let count = 0;
  const probe = Plugin.define({ id: "admission-interrupt-return", effect: ctx => ctx.tool.transform(editor => editor.add({
    name: "admission_hold_cleanup", description: "Hold actual native execution cleanup.", input: Schema.Struct({}), execute: () => Deferred.succeed(entered, undefined).pipe(
      Effect.andThen(Effect.never), Effect.ensuring(Deferred.succeed(cleanup, undefined).pipe(Effect.andThen(Deferred.await(release)))),
    ),
  })) });
  const f = await fixture(async () => {
    if (!sent) { sent = true; return response(++count, { name: "admission_hold_cleanup", arguments: {} }); }
    return response(++count);
  }, { plugins: [probe] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    try {
      yield* host.session.prompt({ sessionID: root.id, text: "Inspect native interrupt completion boundary." });
      yield* Deferred.await(entered).pipe(Effect.timeout("5 seconds"));
      yield* host.session.interrupt({ sessionID: root.id, resume: false }).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(cleanup).pipe(Effect.timeout("5 seconds"));
      const state = yield* host.session.get({ sessionID: root.id });
      assert.ok(state.time.busy); assert.equal(state.time.idle, undefined, "interrupt receipt must precede idle while cleanup is blocked");
      assert.equal(yield* Deferred.isDone(release), false);
    } finally { yield* Deferred.succeed(release, undefined); }
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: root.id })).outcome, "interrupted");
    console.log(JSON.stringify({ contract: "native-interrupt-before-idle", sessionID: root.id }));
  })));
});


// Self-contained so the exact same native exercise can run in an isolated Node
// process without importing this test module or starting a shared service.
async function durableAdmissionPhase(input: {
  root: string; directory: string; config: string; responses: string;
  stableID: string; sessionID?: string; compact?: boolean;
}) {
  const assert: typeof import("node:assert/strict") = (await import("node:assert/strict")).default;
  const { join } = await import("node:path");
  const { readFile } = await import("node:fs/promises");
  const sdkVersion: string = JSON.parse(await readFile(join(process.cwd(), "node_modules/@opencode/sdk/package.json"), "utf8")).version;
  const { Effect, Schema } = await import("effect");
  const { OpenCode } = await import("@opencode/sdk/effect");
  const { Plugin, Agent, Model, Provider } = await import("@opencode/plugin/effect");
  const { Session } = await import("@opencode/schema/session");
  const { SessionMessage } = await import("@opencode/schema/session-message");
  const { Location } = await import("@opencode/schema/location");
  const { AbsolutePath } = await import("@opencode/schema/schema");
  const { fixtureTurnResponse } = await import(input.responses) as typeof import("./responses.js");
  let requests = 0; let taskExecutions = 0; let compactionHooks = 0; let closed = false;
  const key = "durable-native-admission-work";
  const model = { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") };
  const stableID = SessionMessage.ID.make(input.stableID);
  const hostEffect = OpenCode.create<never>({
    app: { version: sdkVersion }, database: { path: join(input.root, "durable-native.db") },
    config: { directory: input.config, project: false, claude: false, content: JSON.stringify({
      providers: { fixture: { package: "@opencode/ai/providers/openai-compatible/responses", settings: { baseURL: "http://fixture.invalid/v1", apiKey: "local-fixture", transport: "http" }, models: { fixture: { capabilities: { tools: true } } } } },
      agents: { "ash-nazg": { mode: "primary", model: "fixture/fixture", permissions: [{ action: "*", resource: "*", effect: "allow" }] } },
    }) },
    models: { fetch: false, snapshot: false }, fs: { filewatcher: false, fff: false },
    plugins: [Plugin.define({ id: "durable-native-admission-probe", effect: ctx => Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Effect.sync(() => { closed = true; }));
      yield* ctx.session.hook("title", event => Effect.sync(() => { event.result = "Fixture"; }));
      yield* ctx.session.hook("compaction", event => Effect.sync(() => { compactionHooks++; event.result = { summary: "Completed inspection; no pending work." }; }));
      yield* ctx.tool.transform(editor => editor.add({ name: "durable_task", description: "Count actual native work.", input: Schema.Struct({}), execute: () => Effect.sync(() => {
        taskExecutions++; return { content: "Executed durable fixture work" };
      }) }));
    }) })],
    fetch: async (url: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(url, init); assert.equal(new URL(request.url).hostname, "fixture.invalid");
      const body = await request.json() as { input?: Array<{ type?: string }> }; requests++;
      if (!JSON.stringify(body.input).includes(key) || body.input?.at(-1)?.type === "function_call_output") return fixtureTurnResponse(requests);
      return fixtureTurnResponse(requests, { calls: [{ name: "durable_task", arguments: {} }] });
    },
  });
  const result = await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<unknown, unknown, import("effect").Scope.Scope> {
    const host: import("effect").Effect.Success<typeof hostEffect> = yield* hostEffect;
    const root = input.sessionID ? yield* host.session.get({ sessionID: Session.ID.make(input.sessionID) }) : yield* host.session.create({ agent: Agent.ID.make("ash-nazg"), model, location: Location.Ref.make({ directory: AbsolutePath.make(input.directory) }) });
    const snapshot = () => Effect.gen(function* (): Effect.fn.Return<{ stableMessages: number; taskRecords: number; compactions: number; requests: number; taskExecutions: number }, unknown> {
      const page = yield* host.message.list({ sessionID: root.id, limit: 100, order: "asc" });
      const messages = page.data as SessionMessage.Info[];
      const tools = messages.flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "tool" && p.name === "durable_task" && p.state.status === "completed") : []);
      const stable = yield* host.session.message.get({ sessionID: root.id, messageID: stableID });
      assert.equal(stable.type, "synthetic");
      return { stableMessages: messages.filter(m => m.id === stableID && m.type === "synthetic").length, taskRecords: tools.length, compactions: messages.filter(m => m.type === "compaction" && m.status === "completed").length, requests, taskExecutions };
    });
    const send = (id: SessionMessage.ID): Effect.Effect<unknown, unknown> => host.session.synthetic({ sessionID: root.id, id, text: key, metadata: { admissionContract: "durable" }, delivery: "queue", resume: true });
    if (!input.sessionID) {
      yield* host.session.prompt({ sessionID: root.id, text: "Initialize durable native inspection." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      const receipt = yield* Effect.exit(send(stableID).pipe(Effect.andThen(Effect.fail(new Error("sender receipt lost after native acceptance")))));
      assert.equal(receipt._tag, "Failure");
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal(taskExecutions, 1);
    }
    const before = yield* snapshot(); assert.equal(before.stableMessages, 1); assert.equal(before.taskRecords, 1);
    if (input.compact) {
      yield* host.session.compact({ sessionID: root.id });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("10 seconds"));
      assert.equal(compactionHooks, 1, "real native compaction must reach its summary hook");
      assert.equal((yield* snapshot()).compactions, 1, "native message API must record completed compaction");
    }
    const beforeRetry = yield* snapshot();
    // On the first host/process, close immediately after execution and lost
    // receipt: the FIRST retry must occur only after the durability boundary.
    const retried = !!input.sessionID || !!input.compact;
    if (retried) {
      yield* send(stableID);
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    }
    const afterRetry = yield* snapshot();
    assert.equal(afterRetry.stableMessages, 1); assert.equal(afterRetry.taskRecords, 1);
    assert.equal(afterRetry.requests, beforeRetry.requests, "stable ID retry must not request new inference");
    assert.equal(afterRetry.taskExecutions, beforeRetry.taskExecutions, "stable ID retry must not re-execute work");
    if (input.sessionID || input.compact) {
      const differentID = SessionMessage.ID.create(); yield* send(differentID);
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    }
    const afterDifferentID = yield* snapshot();
    assert.equal(afterDifferentID.taskRecords, input.sessionID || input.compact ? 2 : 1);
    assert.equal(afterDifferentID.taskExecutions, beforeRetry.taskExecutions + (input.sessionID || input.compact ? 1 : 0));
    return { pid: process.pid, sessionID: root.id, stableID, retried, compactionHooks, before, beforeRetry, afterRetry, afterDifferentID };
  }))) as { pid: number; sessionID: string; stableID: string; retried: boolean; compactionHooks: number; before: { taskRecords: number }; afterRetry: { taskRecords: number } };
  // Effect.scoped has finished and awaited the actual SDK host.close finalizer.
  assert.equal(closed, true, "native plugin lifetime must be finalized before phase returns");
  return { ...result, hostScopeClosed: closed };
}

for (const boundary of ["sdk-host-reopen", "node-process-restart", "native-session-compaction"] as const) {
  test(`native synthetic stable ID remains deduplicated across ${boundary}`, { timeout: 60000 }, async () => {
    const f = await fixture(async () => response(1)); // Prepare isolated directories only; do not acquire its host.
    const base = { root: f.root, directory: f.directory, config: f.config, responses: new URL("./responses.js", import.meta.url).href, stableID: SessionMessage.ID.create() };
    if (boundary === "native-session-compaction") {
      const compacted = await durableAdmissionPhase({ ...base, compact: true });
      console.log(JSON.stringify({ contract: "durable-native-dedup", boundary, compacted })); return;
    }
    const run = async (input: Parameters<typeof durableAdmissionPhase>[0]) => {
      if (boundary === "sdk-host-reopen") return durableAdmissionPhase(input);
      const script = `(${durableAdmissionPhase.toString()})(${JSON.stringify(input)}).then(result => console.log("ADMISSION_PHASE " + JSON.stringify(result))).catch(error => { console.error(error); process.exitCode=1; });`;
      const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "--eval", script], { cwd: process.cwd(), timeout: 25000, maxBuffer: 1024 * 1024 });
      const line = stdout.split("\n").find(line => line.startsWith("ADMISSION_PHASE ")); assert.ok(line, stdout);
      return JSON.parse(line.slice("ADMISSION_PHASE ".length)) as Awaited<ReturnType<typeof durableAdmissionPhase>>;
    };
    // First phase executes and loses its sender receipt, then the SDK scope AND
    // Node process (when selected) fully close before the second is constructed.
    const first = await run(base);
    // Replay the stable ID in the exact same database, then execute a distinct ID
    // to prove the reopened host is live rather than silently dropping work.
    const second = await run({ ...base, sessionID: first.sessionID });
    assert.equal(second.sessionID, first.sessionID); assert.equal(first.retried, false); assert.equal(second.retried, true); assert.equal(first.hostScopeClosed, true); assert.equal(second.hostScopeClosed, true);
    assert.equal(boundary === "node-process-restart" ? first.pid !== second.pid : first.pid === second.pid, true);
    console.log(JSON.stringify({ contract: "durable-native-dedup", boundary, first, second }));
  });
}


for (const explicitAsk of [false, true]) {
  test(`native versus Rings child profile ${explicitAsk ? "EXPLICIT ASK" : "UNSET"} under ancestor SESSION ALLOW`, { timeout: 30000 }, async () => {
    for (const rings of [false, true]) {
      const ready = Deferred.makeUnsafe<void>(); const checked = Deferred.makeUnsafe<void>();
      const turns = new Map<string, number>(); let count = 0; let workerID!: Session.ID; let written = false;
      const path = "profile-rule.txt";
      const childRules = explicitAsk ? [{ action: "edit", resource: path, effect: "ask" as const }] : [];
      let actualProfile: ReadonlyArray<{ action: string; resource: string; effect: "allow" | "ask" | "deny" }> = [];
      const asked: Array<{ sessionID: string; action: string; resources: readonly string[] }> = [];
      const probe = Plugin.define({ id: `admission-profile-match-${explicitAsk}-${rings}`, effect: ctx => Effect.gen(function* () {
        // Remove inherited native defaults so [] really means NO matching rule,
        // not a fixture profile with a hidden broad allow/deny or implicit ask.
        yield* ctx.agent.transform(editor => editor.update("rings-worker", agent => { agent.permissions = [...childRules]; }));
        yield* ctx.tool.transform(editor => {
          editor.add({ name: "admission_profile_dispatch", description: "Direct native baseline; do not start a Rings workflow.", input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
            const native = (yield* ctx.tool.list()).find(t => t.id === "subagent"); assert.ok(native);
            return yield* native.execute({ agent: "rings-worker", description: "Profile rule baseline", prompt: "Write the bounded fixture artifact" }, context);
          }).pipe(Effect.orDie) });
          editor.add({ name: "admission_profile_write", description: "Attempt actual native edit authorization.", input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
            workerID = context.sessionID;
            actualProfile = (yield* ctx.agent.get({ agentID: Agent.ID.make("rings-worker") })).data.permissions;
            const native = (yield* ctx.tool.list()).find(t => t.id === "write"); assert.ok(native);
            yield* native.execute({ path, content: "native-policy-observed" }, context);
            written = true; yield* Deferred.succeed(checked, undefined); return { content: "Written" };
          }).pipe(Effect.orDie) });
        });
      }) });
      const f = await fixture(async body => {
        const n = (turns.get(body.model) ?? 0) + 1; turns.set(body.model, n);
        const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
        if (body.model === "ash-nazg" && n === 1) return rings ? call("rings_start", { interpretation: "Distinguish unset from ask", constraints: "Explicit session allow", acceptance: "Actual authorization" }) : call("admission_profile_dispatch", {});
        if (body.model === "rings-game-master" && n === 1) return call("rings_plan", { milestone: "plan", artifact: "profile-rule", question: "Check explicit versus absent profile rules" });
        if (body.model === "rings-game-master" && n === 2) return call("rings_assign", { role: "worker", objective: "Write fixture artifact", boundaries: "Native policy within declared fixture path", acceptance: "Observe authorization", dependencies: [], writes: [path] });
        if (body.model === "rings-worker" && n === 1) return call("admission_profile_write", {});
        return response(++count);
      }, { plugins: [probe] });
      await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
        const host = yield* f.host;
        yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
          if (event.type === "server.connected") { yield* Deferred.succeed(ready, undefined); return; }
          if (event.type === "permission.asked") {
            asked.push({ sessionID: event.data.sessionID, action: event.data.action, resources: event.data.resources });
            yield* host.permission.reply({ sessionID: event.data.sessionID, requestID: event.data.id, decision: "once" });
          }
        })), Effect.forkScoped);
        yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
        const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
        yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }] });
        yield* host.session.prompt({ sessionID: root.id, text: "Check actual explicit or absent child edit policy." });
        yield* Deferred.await(checked).pipe(Effect.timeout("10 seconds"));
        yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("5 seconds"));
        console.log(JSON.stringify({ contract: "native-versus-rings-unset-ask", rings, explicitAsk, actualProfile, asked, written }));
        const { relevant, fromRules } = yield* Effect.promise(() => import("@opencode/core/permission/policy"));
        assert.deepEqual(relevant(fromRules(actualProfile), "edit"), childRules, "actual edit policy must match exactly; native browser/skill restrictions do not apply");
        assert.equal(written, true);
        assert.equal(yield* Effect.promise(() => readFile(join(f.directory, path), "utf8")), "native-policy-observed");
        assert.deepEqual(asked, rings && explicitAsk ? [{ sessionID: workerID, action: "edit", resources: [path] }] : [], "UNSET adds no approval; explicit child ASK is preserved only by the Rings meet policy");
        const record = (yield* host.session.context({ sessionID: workerID })) as SessionMessage.Info[];
        assert.ok(record.some(m => m.type === "assistant" && m.content.some(p => p.type === "tool" && p.name === "admission_profile_write" && p.state.status === "completed")));
      })));
    }
  });
}


test("isolated project Always grant cannot bypass explicit Rings ASK or native deny caps", { timeout: 30000 }, async () => {
  const ready = Deferred.makeUnsafe<void>(); const workerReady = Deferred.makeUnsafe<void>();
  let mode = "managed"; let count = 0; let workerID!: Session.ID; const turns = new Map<string, number>();
  const path = "always-cap.txt";
  const asked: Array<{ sessionID: string; action: string; resources: readonly string[]; decision: "always" | "reject" }> = [];
  const attempts: Array<{ mode: string; ok: boolean; error?: string }> = [];
  const probe = Plugin.define({ id: "admission-always-grant", effect: ctx => Effect.gen(function* () {
    yield* ctx.agent.transform(editor => {
      editor.update("rings-worker", agent => { agent.permissions = [{ action: "edit", resource: path, effect: "ask" }]; });
      editor.update("rings-owner", agent => { agent.permissions = [{ action: "edit", resource: path, effect: "deny" }]; });
    });
    yield* ctx.tool.transform(editor => editor.add({ name: "admission_saved_write", description: "Attempt a real native write against an isolated saved grant.", options: { codemode: false }, input: Schema.Struct({ content: Schema.String }), execute: (input, context) => Effect.gen(function* () {
      if (mode === "managed") { workerID = context.sessionID; yield* Deferred.succeed(workerReady, undefined); }
      const native = (yield* ctx.tool.list()).find(t => t.id === "write"); assert.ok(native);
      const result = yield* Effect.exit(native.execute({ path, content: input.content }, context));
      const attempt = { mode, ok: Exit.isSuccess(result), ...Exit.isFailure(result) ? { error: JSON.stringify(Cause.squash(result.cause)) } : {} };
      attempts.push(attempt); return { content: JSON.stringify(attempt) };
    }).pipe(Effect.orDie) }));
  }) });
  const f = await fixture(async body => {
    const key = `${mode}:${body.model}`; const n = (turns.get(key) ?? 0) + 1; turns.set(key, n);
    const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
    if (mode !== "managed") return n === 1 && JSON.stringify(body.input).includes(`Attempt saved-grant phase: ${mode}`) ? call("admission_saved_write", { content: mode }) : response(++count);
    if (body.model === "ash-nazg" && n === 1) return call("rings_start", { interpretation: "Check saved project grant caps", constraints: "Explicit worker ask", acceptance: "Always does not bypass boundaries" });
    if (body.model === "rings-game-master" && n === 1) return call("rings_plan", { milestone: "plan", artifact: "always-cap", question: "Inspect saved grant scope and caps" });
    if (body.model === "rings-game-master" && n === 2) return call("rings_assign", { role: "worker", objective: "Check Always approval", boundaries: "Same bounded file", acceptance: "Approve then reject", dependencies: [], writes: [path] });
    if (body.model === "rings-worker" && n <= 2) return call("admission_saved_write", { content: n === 1 ? "approved-first-content" : "must-not-overwrite" });
    return response(++count);
  }, { plugins: [probe] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
      if (event.type === "server.connected") { yield* Deferred.succeed(ready, undefined); return; }
      if (event.type !== "permission.asked") return;
      const decision = asked.length === 0 ? "always" : "reject";
      asked.push({ sessionID: event.data.sessionID, action: event.data.action, resources: event.data.resources, decision });
      yield* host.permission.reply({ sessionID: event.data.sessionID, requestID: event.data.id, decision });
    })), Effect.forkScoped);
    yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
    const location = Location.Ref.make({ directory: AbsolutePath.make(f.directory) });
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location });
    assert.deepEqual(yield* host.permission.saved.list({ projectID: root.projectID }), [], "isolated fixture project starts with no saved grant");
    yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }] });
    yield* host.session.prompt({ sessionID: root.id, text: "Check actual Always grant and explicit caps." });
    yield* Deferred.await(workerReady).pipe(Effect.timeout("10 seconds"));
    yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("5 seconds"));
    console.log(JSON.stringify({ contract: "native-project-always-managed", asked, attempts }));
    assert.deepEqual(asked, ["always", "reject"].map(decision => ({ sessionID: workerID, action: "edit", resources: [path], decision })));
    assert.deepEqual(attempts.map(a => a.ok), [true, false], JSON.stringify(attempts));
    assert.match(attempts[1]!.error!, /Permission.DeclinedError/);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, path), "utf8")), "approved-first-content", "reject preserves first content despite saved Always");
    const grants = (yield* host.permission.saved.list({ projectID: root.projectID })) as Array<{ projectID: string; action: string; resource: string }>;
    assert.ok(grants.some(g => g.projectID === root.projectID && g.action === "edit"), JSON.stringify(grants));
    const { evaluate, fromRules } = yield* Effect.promise(() => import("@opencode/core/permission/policy"));
    assert.equal(evaluate(fromRules(grants.map(g => ({ action: g.action, resource: g.resource, effect: "allow" as const }))), "edit", path).effect, "allow", "saved grant must actually cover the repeated path");
    const managedSessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    for (const session of managedSessions.filter(s => s.id !== root.id)) yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    // New native children are deliberately NOT registered Rings actors. This
    // proves the saved project grant really permits the explicit-ASK baseline,
    // while configured hard denies win before the Rings permission hook.
    for (const phase of ["saved-native-baseline", "child-role-deny", "ancestor-session-deny"]) {
      mode = phase;
      const parent = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location });
      if (phase === "ancestor-session-deny") yield* host.session.update({ sessionID: parent.id, permissions: [{ action: "edit", resource: path, effect: "deny" }] });
      const role = phase === "child-role-deny" ? "rings-owner" : "rings-worker";
      const child = yield* host.session.create({ parentID: parent.id, agent: Agent.ID.make(role), model: roleModel(role) });
      yield* host.session.prompt({ sessionID: child.id, text: `Attempt saved-grant phase: ${phase}` });
      yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
      const attempt = attempts.at(-1)!; assert.equal(attempt.mode, phase);
      assert.equal(attempt.ok, phase === "saved-native-baseline", JSON.stringify(attempt));
      if (!attempt.ok) assert.match(attempt.error!, /Permission.BlockedError/);
      assert.equal(asked.length, 2, "project grant permits baseline; hard denies must not ask");
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, path), "utf8")), "saved-native-baseline", "both denies preserve baseline content");
    }
    console.log(JSON.stringify({ contract: "native-project-always-cap", projectID: root.projectID, grants, asked, attempts }));
  })));
});


test("running child obeys a LIVE root SESSION cap tightened after binding", { timeout: 30000 }, async () => {
  const held = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>(); const checked = Deferred.makeUnsafe<void>();
  const turns = new Map<string, number>(); let count = 0; let childID!: Session.ID;
  const blockedPath = "live-protected.txt"; const allowedPath = "live-allowed.txt";
  const attempts: Array<{ path: string; ok: boolean; error?: string }> = [];
  const probe = Plugin.define({ id: "admission-live-ancestor-cap", effect: ctx => Effect.gen(function* () {
    yield* ctx.session.hook("context", event => Effect.sync(() => { if (event.agent === "rings-worker") childID = Session.ID.make(event.sessionID); }));
    yield* ctx.tool.transform(editor => editor.add({ name: "admission_live_write", description: "Attempt native writes after live ancestor policy change.", options: { codemode: false }, input: Schema.Struct({}), execute: (_, context) => Effect.gen(function* () {
      const native = (yield* ctx.tool.list()).find(t => t.id === "write"); assert.ok(native);
      for (const path of [blockedPath, allowedPath]) {
        const result = yield* Effect.exit(native.execute({ path, content: "live-write" }, context));
        attempts.push({ path, ok: Exit.isSuccess(result), ...Exit.isFailure(result) ? { error: JSON.stringify(Cause.squash(result.cause)) } : {} });
      }
      yield* Deferred.succeed(checked, undefined); return { content: JSON.stringify(attempts) };
    }).pipe(Effect.orDie) }));
  }) });
  const f = await fixture(async body => {
    const n = (turns.get(body.model) ?? 0) + 1; turns.set(body.model, n);
    const call = (name: string, args: unknown) => response(++count, { name, arguments: args });
    if (body.model === "ash-nazg" && n === 1) return call("rings_start", { interpretation: "Validate live session caps", constraints: "Respect tightened root policy", acceptance: "Denied write never occurs" });
    if (body.model === "rings-game-master" && n === 1) return call("rings_plan", { milestone: "plan", artifact: "live-cap", question: "Inspect live root permission enforcement" });
    if (body.model === "rings-game-master" && n === 2) return call("rings_assign", { role: "worker", objective: "Attempt bounded writes", boundaries: "Live session policy within declared fixture paths", acceptance: "Allowed control and protected artifact", dependencies: [], writes: [blockedPath, allowedPath] });
    if (body.model === "rings-worker" && n === 1) {
      Effect.runSync(Deferred.succeed(held, undefined)); await Effect.runPromise(Deferred.await(release));
      return call("admission_live_write", {});
    }
    return response(++count);
  }, { plugins: [probe], workerPermissions: [{ action: "*", resource: "*", effect: "allow" }] });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }] });
    try {
      yield* host.session.prompt({ sessionID: root.id, text: "Begin the live cap check." });
      yield* Deferred.await(held).pipe(Effect.timeout("10 seconds"));
      const before = yield* host.session.get({ sessionID: childID }); assert.ok(before.time.busy); assert.ok(before.parentID);
      assert.equal((yield* host.session.get({ sessionID: before.parentID })).parentID, root.id, "actual root -> GM -> worker ancestry");
      // The child is already bound/running. Update ONLY the root SESSION, never
      // the child's profile/session: this cannot pass via a dispatch snapshot.
      yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }, { action: "edit", resource: blockedPath, effect: "deny" }] });
      assert.deepEqual((yield* host.session.get({ sessionID: childID })).permissions, before.permissions);
      yield* Deferred.succeed(release, undefined);
      yield* Deferred.await(checked).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: childID }).pipe(Effect.timeout("5 seconds"));
      console.log(JSON.stringify({ contract: "live-root-session-cap", rootID: root.id, childID, attempts, childSessionRulesUnchanged: true }));
      assert.deepEqual(attempts.map(a => ({ path: a.path, ok: a.ok })), [{ path: blockedPath, ok: false }, { path: allowedPath, ok: true }]);
      assert.match(attempts[0]!.error!, /Permission.BlockedError/);
      yield* Effect.promise(() => assert.rejects(readFile(join(f.directory, blockedPath)), { code: "ENOENT" }));
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, allowedPath), "utf8")), "live-write");
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "user-notes.txt"), "utf8")), "Keep this user work.\n");
      assert.deepEqual((yield* host.session.get({ sessionID: childID })).permissions, before.permissions);
    } finally { yield* Deferred.succeed(release, undefined); }
  })));
});
