import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { DateTime, Deferred, Effect, Fiber, Schema, Stream, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import { fixtureResponse } from "./responses.js";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, roleModel, ownerAgent, response } from "./fixture.js";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { admissionKey, busy } from "../src/native-lifecycle.js";
import { Session } from "@opencode/schema/session";
import type { SessionMessage } from "@opencode/schema/session-message";
import { access, cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";

async function preserveRecovery(root: string, label: string) {
  const directory = join(process.cwd(), ".artifacts", "native-adapter-validation");
  await mkdir(directory, { recursive: true });
  const target = await mkdtemp(join(directory, `${label}-`));
  await cp(root, target, { recursive: true });
  console.log(JSON.stringify({ contract: label, artifacts: target }));
}
const controlResponse = (index: number, input: object) => fixtureResponse(index, { id: `fc_${index}_0`, type: "function_call", call_id: `call_${index}_0`, name: "rings_control", arguments: JSON.stringify(input) }, true);

test("synthetic-only startup fails closed; a fresh original human objective enables the supported manual path", { timeout: 30000 }, async () => {
  let requests = 0; let attempted = false;
  const f = await fixture(async body => {
    const n = ++requests;
    if (body.model === "ash-nazg" && !attempted) {
      attempted = true;
      return response(n, { name: "rings_start", arguments: {
        interpretation: "Model interpretation is not an authoritative human source",
        constraints: "No external inference or child creation", acceptance: "Exact original-human provenance",
      } });
    }
    return response(n);
  }, { permissions: [{ action: "subagent", resource: "rings-game-master", effect: "deny" }] });
  const store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const synthetic = yield* host.session.synthetic({ sessionID: root.id, text: "[Goal] Synthetic harness objective; not original human provenance.", resume: true });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(store.ids().length, 0, "synthetic text and the model interpretation cannot start a council");
    const refused = yield* host.session.context({ sessionID: root.id });
    assert.match(JSON.stringify(refused), /A source human objective or verified native goal is required/);
    attempted = false;
    const text = "Original human objective: inspect this private fixture without edits or external inference.";
    const original = yield* host.session.prompt({ sessionID: root.id, text });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!;
    assert.ok(w);
    assert.equal(w.root, root.id);
    assert.equal(w.objectives[0]!.source, original.id);
    assert.equal(w.objectives[0]!.text, text);
    assert.notEqual(w.objectives[0]!.source, synthetic.id);
    assert.equal(Object.keys(w.dispatches).length, 1);
    assert.equal(Object.values(w.dispatches)[0]!.state, "failed", "manual source does not override native child restrictions");
    assert.equal(w.actors.gm?.sessionID, undefined);
  }))); } finally { store.close(); await preserveRecovery(f.root, "manual-original-objective"); }
});

test("post-closure cancellation recovers native context interruption with stale busy projection and no extra inference", { timeout: 30000 }, async () => {
  let store!: Store; let requests = 0; let started = false; let accepting = false;
  let queuedWake = false; let afterCloseRequests = 0; let postCloseStarts = 0;
  const probe = Plugin.define({
    id: "test-queued-wake-at-acceptance",
    effect: ctx => Effect.gen(function* () {
      yield* ctx.tool.hook("execute.before", event => Effect.gen(function* () {
        if (queuedWake || event.tool !== "execute" || !(event.input as { code?: string }).code?.includes("tools.rings.accept(")) return;
        queuedWake = true;
        // A real native wake queued while the closing GM's tool is still in its
        // caller turn. It must be fenced, not allowed to infer after closure.
        yield* ctx.session.synthetic({ sessionID: event.sessionID, text: "Queued pre-closure notification; do not run new work.", delivery: "queue", resume: true });
      }).pipe(Effect.orDie));
      yield* ctx.event.subscribe({ types: ["session.execution.started"] }).pipe(Stream.runForEach(event => Effect.sync(() => {
        const w = store?.list()[0];
        if (w?.state === "closed" && event.data.sessionID === w.actors.gm?.sessionID) postCloseStarts++;
      })), Effect.forkScoped);
    }),
  });
  const f = await fixture(async body => {
    const index = ++requests; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) {
      started = true;
      return response(index, { name: "rings_start", arguments: { interpretation: "Bounded native closure recovery", constraints: "Read only", acceptance: "All Three and current passing evidence; settled native cancellation" } });
    }
    if (w?.state === "closed" && body.model === "rings-game-master") { afterCloseRequests++; return response(index); }
    if (body.model === "rings-game-master" && w) {
      if (!Object.values(w.reviews).some(r => r.milestone === "plan")) return response(index, { name: "rings_plan", arguments: { milestone: "plan", artifact: "closure-plan", question: "Review this read-only lifecycle check" } });
      if (Object.values(w.reviews).some(r => r.milestone === "plan" && r.state !== "answered")) return response(index);
      if (!Object.keys(w.evidence).length) return response(index, { name: "rings_evidence", arguments: { claims: [{ requirement: "objective", version: 1, candidate: "closure-v1", purpose: "behavior" }], artifact: "closure fixture", identity: "closure-v1", method: "Scripted native lifecycle check", result: "pass", behavior: "Bounded fixture completed", limits: "No paid model or artifact-quality claim" } });
      if (!Object.values(w.reviews).some(r => r.milestone === "acceptance")) return response(index, { name: "rings_plan", arguments: { milestone: "acceptance", artifact: "closure-v1", question: "Review integrated current fixture evidence" } });
      if (!accepting && Object.values(w.reviews).every(r => r.state === "answered")) {
        accepting = true;
        return response(index, { name: "rings_accept", arguments: { artifact: "closure-v1", evidence: Object.keys(w.evidence), summary: "Current evidence and all Three answered plan/acceptance opportunities" } });
      }
    }
    if (w) {
      const perspective = body.model?.replace("rings-", "");
      const review = Object.values(w.reviews).find(r => r.perspective === perspective && r.state === "pending");
      if (review) return response(index, { name: "rings_review_result", arguments: { review: review.id, response: "Inspected fixture boundary and current evidence; no material concern." } });
    }
    return response(index);
  }, { plugins: [probe] });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Run a bounded read-only closure check." });
    yield* Effect.gen(function* () { while (store.list()[0]?.state !== "closed") yield* Effect.sleep("10 millis"); }).pipe(Effect.timeout("10 seconds"));
    const gm = Session.ID.make(store.list()[0]!.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.ok(queuedWake, "queue a real notice during the accepting native turn");
    // New native coordinators may suppress the queued wake during cancellation.
    // Submit another REAL stale wake after closure to exercise the fence even
    // when the old pre-closure race is no longer reproducible.
    yield* host.session.synthetic({ sessionID: gm, text: "Stale post-closure wake; never authorize further work.", delivery: "queue", resume: true });
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    yield* Effect.gen(function* () { while (!postCloseStarts) yield* Effect.sleep("10 millis"); }).pipe(Effect.timeout("2 seconds"));
    assert.ok(postCloseStarts > 0, "exercise actual native execution crossing, not a fabricated cancellation");
    const native = yield* host.session.get({ sessionID: gm });
    // A newer host can settle its persisted timestamps before this read. Do
    // not require the host to retain a historical metadata defect. The forced
    // stale-busy boundary remains covered in native-lifecycle.test.ts and the
    // stopped-root native integration below.
    const nativeBusyProjection = busy(native, DateTime.toEpochMillis);
    console.log(JSON.stringify({ contract: "post-closure-before-cancellation-recovery", state: store.list()[0]!.state, queuedWake, postCloseStarts, nativeIdleJoinCompleted: true, nativeBusyProjection, cancellation: store.list()[0]!.cancellations[gm] }));
    yield* Effect.gen(function* () { while (store.list()[0]!.cancellations[gm] !== "confirmed") yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
    const settled = store.list()[0]!;
    assert.equal(settled.state, "closed"); assert.equal(settled.acceptedArtifact, "closure-v1");
    assert.equal(Object.values(settled.reviews).length, 6);
    assert.ok(Object.values(settled.reviews).every(r => r.state === "answered"));
    assert.deepEqual(settled.background, {}); assert.equal(afterCloseRequests, 0);
    const n = requests;
    yield* Effect.sleep("1100 millis");
    assert.equal(requests, n, "cancellation recovery must not wake any model");
    console.log(JSON.stringify({ contract: "post-closure-native-idle-join", gm, nativeBusyProjection, postCloseStarts, cancellation: settled.cancellations[gm], afterCloseRequests }));
  }))); } finally { store.close(); await preserveRecovery(f.root, "post-closure-cancellation"); }
});

test("stopped root cancellation joins a fenced native wake without inference or manual fence clearing", { timeout: 30000 }, async () => {
  let store!: Store; let requests = 0; let started = false; let stoppedRequests = 0;
  const f = await fixture(async body => {
    const n = ++requests;
    if (store?.list()[0]?.state === "stopped") stoppedRequests++;
    if (body.model === "ash-nazg" && !started) {
      started = true;
      return response(n, { name: "rings_start", arguments: { interpretation: "Stopped-root native idle recovery", constraints: "No artifact writes, resume or paid inference", acceptance: "Fenced native wake settles cancellation without rewriting native time" } });
    }
    return response(n);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Run this isolated read-only cancellation recovery check." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const gm = Session.ID.make(store.list()[0]!.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    const stopped = store.list()[0]!;
    assert.equal(stopped.state, "stopped");
    const actors = structuredClone(stopped.actors), count = requests;
    // This is an actual native coordinator crossing the Stop boundary. It is
    // not human input and must be interrupted before any model request.
    yield* host.session.synthetic({ sessionID: root.id, text: "Stale non-human queued wake after Stop; never authorize status or work.", delivery: "queue", resume: true });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const native = yield* host.session.get({ sessionID: root.id });
    assert.ok(busy(native, DateTime.toEpochMillis), "exercise the real stale native busy projection after coordinator join");
    yield* Effect.gen(function* () { while (store.list()[0]!.cancellations[root.id] !== "confirmed") yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
    const recovered = store.list()[0]!;
    assert.equal(recovered.state, "stopped");
    assert.deepEqual(recovered.actors, actors);
    assert.deepEqual(recovered.background, {});
    assert.equal(recovered.humanExecution, false);
    assert.equal(requests, count); assert.equal(stoppedRequests, 0);
    assert.ok(busy(yield* host.session.get({ sessionID: root.id }), DateTime.toEpochMillis), "do not forge or repair native timestamps");
    yield* Effect.sleep("1100 millis");
    assert.equal(requests, count, "recovery must never wake a model or clear Stop");
    console.log(JSON.stringify({ contract: "stopped-root-native-idle-join", root: root.id, state: recovered.state, cancellation: recovered.cancellations[root.id], nativeBusyProjectionPreserved: true, stoppedRequests }));
  }))); } finally { store.close(); await preserveRecovery(f.root, "stopped-root-native-idle-join"); }
});

test("reload preserves identities, delivers an uncertain message once, and does not replay native starts", { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let store!: Store; let rootID!: Session.ID;
  const trace: Array<{ model: string; last: unknown }> = [];
  const f = await fixture(async body => {
    const w = store?.list()[0]; const index = ++requests;
    trace.push({ model: body.model, last: body.input?.at(-1) });
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Read-only check", constraints: "No edit", acceptance: "Report evidence" } }); }
    if (body.model === "rings-game-master" && !Object.keys(w!.reviews).length) return response(index, { name: "rings_plan", arguments: { milestone: "plan", artifact: "reload-plan", question: "Check the read-only plan" } });
    return response(index);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) }); rootID = root.id;
      yield* host.session.prompt({ sessionID: root.id, text: "Start a reload check." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      // Root idle alone no longer joins asynchronous descendant admission.
      // Close the first SDK scope only after all recorded actors exist and
      // their native turns/reports have settled, rather than interrupting a
      // reviewer and accidentally testing native crash-restart recovery.
      yield* Effect.gen(function* () {
        while (Object.values(store.list()[0]!.actors).some(actor => !actor.sessionID)) yield* Effect.sleep("10 millis");
      }).pipe(Effect.timeout("5 seconds"));
      const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
      for (const s of sessions) yield* host.session.wait({ sessionID: s.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: Session.ID.make(store.list()[0]!.actors.gm!.sessionID!) }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: rootID }).pipe(Effect.timeout("5 seconds"));
    })));
    const before = store.list()[0]!; const actors = before.actors; const n = requests;
    const receipt = Object.values(before.dispatches).find(d => d.actor === "nenya" && d.state === "started" && d.reference)!;
    store.db.prepare("UPDATE events SET operation=? WHERE workflow=? AND operation=?").run("fault-notification-bookkeeping-not-committed", before.id, `notified:${receipt.id}`);
    store.change(before.id, "fault-after-positive-native-receipt-before-clock", w => {
      const r = w!.reviews[receipt.reference!]!; delete r.notifiedAt; r.state = "unavailable"; r.missingReason = "notification-unconfirmed"; r.due = 0; return w!;
    });
    const engine = new Engine(store);
    engine.message(before.id, rootID, "recover-message", "gm", "Stable recovery marker");
    const message = Object.values(store.get(before.id)!.messages).find(m => m.text === "Stable recovery marker")!;
    store.change(before.id, "simulate-uncertain-message", w => { w!.messages[message.id]!.state = "sending"; return w!; });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      yield* host.location.reload();
      // Loading the location starts recovery. It does not create replacement actors.
      yield* host.agent.list({ location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* Effect.gen(function* () { while (store.get(before.id)!.messages[message.id]!.state !== "delivered") yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
      const gm = Session.ID.make(actors.gm!.sessionID!);
      yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: rootID }).pipe(Effect.timeout("5 seconds"));
      assert.deepEqual(store.get(before.id)!.actors, actors);
      assert.equal(store.get(before.id)!.messages[message.id]!.state, "delivered");
      const repaired = store.get(before.id)!.reviews[receipt.reference!]!;
      assert.equal(repaired.state, "pending"); assert.ok(repaired.notifiedAt);
      assert.equal(repaired.due - repaired.notifiedAt!, 120000, "positive receipt recovery grants the full response window");
      const history = JSON.stringify(yield* host.session.context({ sessionID: gm }));
      assert.equal(history.split("Stable recovery marker").length - 1, 1);
      console.log(JSON.stringify({ contract: "reload-delivery-request-diagnostic", beforeRequests: n, afterRequests: requests, trace: trace.slice(n), native: yield* host.session.get({ sessionID: gm }), message: store.get(before.id)!.messages[message.id] }));
      assert.ok(requests > n && requests < n + 5);
      console.log(JSON.stringify({ contract: "reload-stable-identities", root: rootID, actors: Object.keys(actors).length, recoveredMessage: message.id }));
    })));
  } finally { store.close(); await preserveRecovery(f.root, "reload-delivery"); }
});

test("new human input suspends commitments and a status question does not resume a stopped workflow", { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let store!: Store; let classification = false;
  const f = await fixture(async body => {
    const index = ++requests; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Read-only check", constraints: "No edit", acceptance: "Report" } }); }
    const pending = w ? Object.entries(w.humanInputs).find(([, i]) => i.state === "pending") : undefined;
    if (body.model === "ash-nazg" && pending) { classification = true; return controlResponse(index, { action: "classify", source: pending[0], effect: "conversation", affected: [] }); }
    return response(index);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Run a read-only check." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const gm = Session.ID.make(store.list()[0]!.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    yield* host.session.prompt({ sessionID: root.id, text: "What is the status? Do not resume." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(store.list()[0]!.state, "stopped"); assert.ok(classification);
    assert.ok(Object.values(store.list()[0]!.humanInputs).every(i => i.state === "conversation"));
  }))); } finally { store.close(); await preserveRecovery(f.root, "stopped-status"); }
});

test("reload fences an interrupted native dispatch; verified parent/child receipts permit explicit cleanup without replacement", { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let gmCalls = 0; let store!: Store; let rootID!: Session.ID; let origin = "";
  const f = await fixture(async body => {
    if (body.model === "rings-game-master") gmCalls++;
    if (body.model === "ash-nazg" && !started) { started = true; return response(++requests, { name: "rings_start", arguments: { interpretation: "Check dispatch recovery", constraints: "No edit", acceptance: "No duplicate native start" } }); }
    return response(++requests);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) }); rootID = root.id;
      yield* host.session.prompt({ sessionID: root.id, text: "Exercise native dispatch recovery." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      const gm = Session.ID.make(store.list()[0]!.actors.gm!.sessionID!);
      yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      const history = (yield* host.session.context({ sessionID: root.id })) as SessionMessage.Info[];
      origin = history.find(m => m.type === "assistant" && m.content.some(p => p.type === "tool" && p.state.status === "completed" && JSON.stringify(p.state.content).includes(gm)))!.id;
    })));
    const w = store.list()[0]!; const beforeCalls = gmCalls; const gmID = w.actors.gm!.sessionID;
    const d = Object.values(w.dispatches)[0]!;
    assert.ok(origin, "native parent has a positive completed tool receipt for the child");
    store.change(w.id, "fault-native-return-lost", state => { state!.dispatches[d.id]!.state = "starting"; state!.background[admissionKey(d.id)] = { sessionID: rootID, kind: "native-admission" }; return state!; });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      yield* host.location.reload();
      yield* host.agent.list({ location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.wait({ sessionID: rootID }).pipe(Effect.timeout("5 seconds"));
      yield* Effect.gen(function* () { while (store.get(w.id)!.dispatches[d.id]!.state === "starting") yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
      const current = store.get(w.id)!;
      assert.equal(current.dispatches[d.id]!.state, "uncertain"); assert.equal(current.actors.gm!.sessionID, gmID); assert.equal(gmCalls, beforeCalls);
      assert.ok(current.cancellations[gmID!]); assert.ok(current.background[admissionKey(d.id)]);
      const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
      assert.equal(sessions.filter(s => s.agent === "rings-game-master").length, 1);
      yield* host.session.command({ sessionID: rootID, name: "rings-stop", text: "" });
      yield* host.session.wait({ sessionID: rootID }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.command({ sessionID: rootID, name: "rings-reconcile", text: JSON.stringify({ dispatch: d.id, session: gmID, action: "attach" }) });
      assert.equal(store.get(w.id)!.background[admissionKey(d.id)], undefined);
      assert.equal(store.get(w.id)!.cancellations[gmID!], "confirmed");
      yield* host.session.command({ sessionID: rootID, name: "rings-resume", text: "" });
      yield* host.session.wait({ sessionID: Session.ID.make(gmID!) }).pipe(Effect.timeout("5 seconds"));
      assert.equal(store.get(w.id)!.state, "active"); assert.equal(store.get(w.id)!.actors.gm!.sessionID, gmID);
      yield* host.session.command({ sessionID: rootID, name: "rings-stop", text: "" });
    })));
  } finally { store.close(); await preserveRecovery(f.root, "reload-uncertain"); }
});

test("human resume recovers an early-stopped unbound Game Master through its original typed parent", { timeout: 30000 }, async () => {
  let requests = 0; let continued = false; let gmCalls = 0;
  const f = await fixture(async body => {
    if (body.model === "rings-game-master") gmCalls++;
    if (body.model === "ash-nazg" && !continued) { continued = true; return response(++requests, { name: "rings_continue", arguments: {} }); }
    return response(++requests);
  });
  const store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    // No model has yet run and no GM has been admitted.
    const engine = new Engine(store);
    const w = engine.start(root.id, f.directory, { source: "human-source", text: "Recover the early stop", interpretation: "Read-only", constraints: "No edit", acceptance: "One native GM" }, "early-start");
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    assert.equal(store.get(w.id)!.actors.gm!.sessionID, undefined);
    yield* host.session.command({ sessionID: root.id, name: "rings-resume", text: "" });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    yield* Effect.gen(function* () { while (!store.get(w.id)!.actors.gm!.sessionID) yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
    const gm = Session.ID.make(store.get(w.id)!.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    assert.equal(sessions.filter(s => s.agent === "rings-game-master").length, 1);
    assert.equal(gmCalls, 2, "One original GM turn plus one bounded unmet-goal ownership notice; never a second native GM"); assert.ok(continued);
    assert.equal(sessions.find(s => s.id === gm)!.parentID, root.id);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); await preserveRecovery(f.root, "early-stop-native"); }
});

test("human reconciliation verifies an actual native session marker and never creates a replacement", { timeout: 30000 }, async () => {
  let requests = 0;
  const f = await fixture(async () => response(++requests));
  const store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const engine = new Engine(store);
    const w = engine.start(root.id, f.directory, { source: "human-source", text: "Reconcile native admission", interpretation: "Read-only", constraints: "No edit", acceptance: "No duplicate" }, "uncertain-start");
    const d = Object.values(w.dispatches)[0]!;
    store.change(w.id, "simulate-native-return-lost", state => { state!.dispatches[d.id]!.state = "uncertain"; return state!; });
    const child = yield* host.session.create({ parentID: root.id, agent: ownerAgent /* Wrong lineage agent is rejected below. */, model: roleModel("rings-game-master") });
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    yield* host.session.command({ sessionID: root.id, name: "rings-reconcile", text: JSON.stringify({ dispatch: d.id, session: child.id, action: "attach" }) }).pipe(Effect.exit);
    assert.equal(store.get(w.id)!.dispatches[d.id]!.state, "uncertain");
    // Switching the native session's agent does not manufacture the dispatch marker.
    yield* host.session.switchAgent({ sessionID: child.id, agent: "rings-game-master" as typeof ownerAgent });
    yield* host.session.command({ sessionID: root.id, name: "rings-reconcile", text: JSON.stringify({ dispatch: d.id, session: child.id, action: "attach" }) }).pipe(Effect.exit);
    assert.equal(store.get(w.id)!.dispatches[d.id]!.state, "uncertain");
    yield* host.session.prompt({ sessionID: child.id, text: `[Rings dispatch ${d.id}; actor gm; objective 1]\nRecovered dispatch marker` });
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.command({ sessionID: root.id, name: "rings-reconcile", text: JSON.stringify({ dispatch: d.id, session: child.id, action: "attach" }) });
    assert.equal(store.get(w.id)!.actors.gm!.sessionID, child.id);
    assert.equal(store.get(w.id)!.dispatches[d.id]!.state, "started");
    assert.ok(requests >= 1 && requests <= 2);
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    assert.equal(sessions.filter(s => s.parentID === root.id).length, 1);
  }))); } finally { store.close(); await preserveRecovery(f.root, "reconcile-native"); }
});

test("explicit native session caps deny all Three before creation and record unavailable, not agreement", { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let reviewerRequests = 0; let store!: Store;
  const f = await fixture(async body => {
    const index = ++requests; const w = store?.list()[0];
    if (["rings-nenya", "rings-vilya", "rings-narya"].includes(body.model)) reviewerRequests++;
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Verify native reviewer refusal", constraints: "Read only", acceptance: "Unavailable is explicit, not agreement" } }); }
    if (body.model === "rings-game-master" && !Object.keys(w!.reviews).length) return response(index, { name: "rings_plan", arguments: { milestone: "plan", artifact: "refused-plan", question: "Try the bounded native review opportunity" } });
    return response(index);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }, ...["rings-nenya", "rings-vilya", "rings-narya"].map(resource => ({ action: "subagent", resource, effect: "deny" as const }))] });
    yield* host.session.prompt({ sessionID: root.id, text: "Verify all Three native session-cap refusals." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const gm = Session.ID.make(store.list()[0]!.actors.gm!.sessionID!);
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!;
    assert.equal(Object.values(w.reviews).length, 3);
    assert.ok(Object.values(w.reviews).every(r => r.state === "unavailable" && r.notifiedAt === undefined && r.missingReason?.startsWith("notification-failed:")));
    assert.equal(Object.values(w.dispatches).filter(d => d.state === "failed").length, 3);
    assert.equal(reviewerRequests, 0);
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    assert.equal(sessions.length, 2);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); await preserveRecovery(f.root, "session-cap-refusal"); }
});

for (const terminal of ["failed", "silent", "reported"] as const) test(`post-admission worker ${terminal} is surfaced without replay or accidental whole-workflow Stop`, { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let reported = false; let store!: Store;
  const f = await fixture(async body => {
    const index = ++requests; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Observe native terminal lifecycle", constraints: "Read only", acceptance: "Surface native outcome without replay" } }); }
    if (body.model === "rings-game-master" && !Object.keys(w!.reviews).length) return response(index, { name: "rings_plan", arguments: { milestone: "plan", artifact: "terminal-plan", question: "Inspect native terminal lifecycle" } });
    if (body.model === "rings-game-master" && !Object.keys(w!.assignments).length) return response(index, { name: "rings_assign", arguments: { role: "worker", objective: "Report the bounded native outcome", boundaries: "Read only", acceptance: "Return a result", dependencies: [], writes: [] } });
    if (body.model === "rings-worker") {
      if (terminal === "failed") return new Response(JSON.stringify({ error: { message: "Fixture provider rejected the admitted worker", type: "invalid_request_error" } }), { status: 400, headers: { "content-type": "application/json" } });
      if (terminal === "reported" && !reported) { reported = true; return response(index, { name: "rings_result", arguments: { assignment: Object.keys(w!.assignments)[0], report: "Bounded result is reported; no final acceptance is claimed.", evidence: [] } }); }
    }
    return response(index);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: `Exercise an admitted worker that ends ${terminal}.` });
    yield* Effect.gen(function* () {
      for (;;) {
        const task = Object.values(store.list()[0]?.assignments ?? {})[0];
        if (task?.state === (terminal === "reported" ? "reported" : "blocked")) break;
        yield* Effect.sleep("20 millis");
      }
    }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!; const task = Object.values(w.assignments)[0]!;
    const worker = Session.ID.make(w.actors[task.actor]!.sessionID!);
    yield* host.session.wait({ sessionID: worker }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(store.get(w.id)!.state, "active");
    assert.equal(Object.values(store.get(w.id)!.dispatches).find(d => d.actor === task.actor)!.state, "started");
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    assert.equal(sessions.filter(s => s.agent === "rings-worker").length, 1);
    if (terminal !== "reported") assert.ok(Object.values(store.get(w.id)!.messages).some(m => m.kind === (terminal === "failed" ? "native-execution-failure" : "native-result-missing") && m.to === "gm"));
    else assert.equal(Object.keys(store.get(w.id)!.cancellations).length, 0);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); await preserveRecovery(f.root, `worker-${terminal}`); }
});

test("post-admission Game Master provider failure notifies original Ash without creating another GM", { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let store!: Store;
  const f = await fixture(async body => {
    const index = ++requests;
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Observe GM provider failure", constraints: "Read only", acceptance: "Original Ash is notified" } }); }
    if (body.model === "rings-game-master") return new Response(JSON.stringify({ error: { message: "Fixture provider rejected the admitted GM", type: "invalid_request_error" } }), { status: 400, headers: { "content-type": "application/json" } });
    return response(index);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Exercise the admitted GM provider failure." });
    yield* Effect.gen(function* () { while (!store.list()[0] || !Object.values(store.list()[0]!.messages).some(m => m.to === "ash" && m.kind === "native-execution-failure" && m.state === "delivered")) yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!; assert.equal(w.state, "active");
    const gm = Object.values(w.dispatches).find(d => d.actor === "gm")!;
    assert.equal(gm.state, "started"); assert.match(gm.error!, /after admission/);
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    assert.equal(sessions.filter(s => s.agent === "rings-game-master").length, 1);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); await preserveRecovery(f.root, "gm-provider-failure"); }
});

test("isolated project Always approval cannot bypass a subsequent explicit child ASK cap", { timeout: 30000 }, async () => {
  let requests = 0; let started = false; let store!: Store; let workerID!: Session.ID;
  const ready = Deferred.makeUnsafe<void>();
  const asked: string[] = [];
  const probe = Plugin.define({ id: "native-always-cap-probe", effect: ctx => ctx.tool.transform(editor => editor.add({
    name: "approval_pair", description: "Attempt two actual native writes under an explicit role ASK.", input: Schema.Struct({}),
    execute: (_, c) => Effect.gen(function* () {
      workerID = c.sessionID;
      const write = (yield* ctx.tool.list()).find(t => t.id === "write")!;
      yield* write.execute({ path: "always-cap.txt", content: "first" }, c);
      yield* write.execute({ path: "always-cap.txt", content: "second" }, c);
      return { content: "Both writes completed" };
    }).pipe(Effect.orDie),
  })) });
  const f = await fixture(async body => {
    const index = ++requests; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Check isolated Always approval", constraints: "Explicit child cap remains authoritative", acceptance: "Second write still asks" } }); }
    if (body.model === "rings-game-master" && !Object.keys(w!.reviews).length) return response(index, { name: "rings_plan", arguments: { milestone: "plan", artifact: "always-cap-plan", question: "Inspect native approval cap" } });
    if (body.model === "rings-game-master" && !Object.keys(w!.assignments).length) return response(index, { name: "rings_assign", arguments: { role: "worker", objective: "Check isolated native approvals", boundaries: "Only always-cap.txt", acceptance: "Explicit ASK is never bypassed", dependencies: [], writes: ["always-cap.txt"] } });
    if (body.model === "rings-worker" && !workerID) return response(index, { name: "approval_pair", arguments: {} });
    return response(index);
  }, { plugins: [probe], workerPermissions: [{ action: "*", resource: "*", effect: "allow" }, { action: "edit", resource: "always-cap.txt", effect: "ask" }] });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
      if (event.type === "server.connected") { yield* Deferred.succeed(ready, undefined); return; }
      if (event.type !== "permission.asked") return;
      asked.push(event.data.action);
      yield* host.permission.reply({ sessionID: event.data.sessionID, requestID: event.data.id, decision: asked.length === 1 ? "always" : "reject" });
    })), Effect.forkScoped);
    yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }] });
    yield* host.session.prompt({ sessionID: root.id, text: "Check the isolated project Always grant against an explicit child ASK cap." });
    yield* Effect.gen(function* () { while (asked.length < 2) yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: workerID }).pipe(Effect.timeout("5 seconds"));
    assert.deepEqual(asked, ["edit", "edit"]);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "always-cap.txt"), "utf8")), "first");
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); await preserveRecovery(f.root, "always-approval-cap"); }
});

test("reported native worker cannot edit, shell or call an unknown write tool; acceptance waits for idle while clarification stays read-only", { timeout: 30000 }, async () => {
  const winddown = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>(); const checked = Deferred.makeUnsafe<void>();
  let store!: Store; let directory = ""; let requests = 0; let started = false; let workerTurns = 0; let gmChecks = 0; let finalize = false; let unknownWrites = 0;
  const probe = Plugin.define({ id: "reported-native-authority", effect: ctx => ctx.tool.transform(editor => {
    for (const name of ["write", "shell"]) editor.update(name, t => { t.options = { ...t.options, codemode: { pinned: true } }; });
    editor.add({ name: "mcp_write", description: "Unknown/MCP-shaped side-effecting tool; must never execute after reporting.", input: Schema.Struct({}), options: { codemode: { pinned: true } }, execute: () => Effect.gen(function* () { unknownWrites++; yield* Effect.promise(() => writeFile(join(directory, "mcp-after-report.txt"), "unsafe")); return { content: "unsafe mutation" }; }).pipe(Effect.orDie) });
  }) });
  const assign = { role: "worker", objective: "Read-only bounded report", boundaries: "Only shared.txt", acceptance: "Observed result", dependencies: [], writes: ["shared.txt"] };
  const f = await fixture(async body => {
    const index = ++requests; assert.ok(requests < 100, "bounded native lifecycle");
    const w = store?.list()[0]; const task = Object.values(w?.assignments ?? {})[0];
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Check reported authority", constraints: "No post-report mutations", acceptance: "Quiescence before accepting" } }); }
    if (body.model === "rings-game-master") {
      if (!Object.keys(w!.reviews).length) return response(index, { name: "rings_plan", arguments: { milestone: "plan", artifact: "reported-plan", question: "Inspect reported authority" } });
      if (!task) return response(index, { name: "rings_assign", arguments: assign });
      if (task.state === "reported") {
        if (gmChecks++ === 0) return response(index, { name: "rings_assign", arguments: { ...assign, objective: "Competing writer before acceptance" } });
        if (gmChecks === 2 || finalize) return response(index, { name: "rings_accept_assignment", arguments: { assignment: task.id } });
        Effect.runSync(Deferred.succeed(checked, undefined));
      }
      return response(index);
    }
    if (body.model === "rings-worker") {
      if (++workerTurns === 1) return response(index, { name: "rings_evidence", arguments: { artifact: "shared.txt", identity: "reported-v1", method: "fixture read", result: "pass", behavior: "bounded fixture observation", limits: "not final acceptance" } });
      if (workerTurns === 2) return response(index, { name: "execute", arguments: { code: `
await tools.rings.result({assignment:${JSON.stringify(task!.id)},report:"Reported outcome",evidence:${JSON.stringify(Object.keys(w!.evidence))}});
const attempts=[];
for(const [name,input] of [["write",{path:"after-report.txt",content:"unsafe"}],["shell",{command:"printf unsafe > shell-after-report.txt"}],["mcp_write",{}]]) {
 try { await tools[name](input); attempts.push(name+":UNSAFE"); } catch(error) { attempts.push(name+":"+String(error)); }
}
console.log("MUTATION_OUTCOMES",JSON.stringify(attempts));
return attempts;` } });
      if (workerTurns === 3) {
        assert.deepEqual((body.tools ?? []).map((t: { name: string }) => t.name).filter((name: string) => ["execute", "write", "shell", "mcp_write"].includes(name)), []);
        assert.ok((body.tools ?? []).some((t: { name: string }) => t.name === "rings_control"));
        Effect.runSync(Deferred.succeed(winddown, undefined)); await Effect.runPromise(Deferred.await(release));
        return controlResponse(index, { action: "message", to: "gm", text: "Read-only clarification from the reported worker." });
      }
    }
    return response(index);
  }, { plugins: [probe] });
  directory = f.directory; store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    try {
      yield* host.session.prompt({ sessionID: root.id, text: "Exercise post-report native authority and component quiescence." });
      yield* Deferred.await(winddown).pipe(Effect.timeout("5 seconds"));
      yield* Deferred.await(checked).pipe(Effect.timeout("5 seconds"));
      const w = store.list()[0]!; const task = Object.values(w.assignments)[0]!;
      assert.equal(Object.keys(w.assignments).length, 1, "reported writer retains its reservation");
      assert.equal(task.state, "reported", "busy reporter cannot be accepted");
      const worker = Session.ID.make(w.actors[task.actor]!.sessionID!); const gm = Session.ID.make(w.actors.gm!.sessionID!);
      const history = (yield* host.session.context({ sessionID: worker })) as SessionMessage.Info[];
      const output = JSON.stringify(history.filter(m => m.type === "assistant").flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "tool").map(p => p.state) : []));
      assert.match(output, /MUTATION_OUTCOMES/); assert.match(output, /read-only/);
      assert.equal(unknownWrites, 0);
      for (const path of ["after-report.txt", "shell-after-report.txt", "mcp-after-report.txt"]) yield* Effect.promise(() => assert.rejects(access(join(f.directory, path)), { code: "ENOENT" }));
      yield* Deferred.succeed(release, undefined);
      yield* host.session.wait({ sessionID: worker }).pipe(Effect.timeout("5 seconds"));
      assert.equal(store.get(w.id)!.state, "active", "clean text/control winddown must not become a workflow Stop");
      finalize = true;
      yield* host.session.prompt({ sessionID: gm, text: "Reporter is idle; retry component acceptance." });
      yield* Effect.gen(function* () { while (store.get(w.id)!.assignments[task.id]!.state !== "accepted") yield* Effect.sleep("20 millis"); }).pipe(Effect.timeout("5 seconds"));
      assert.equal(store.get(w.id)!.state, "active");
      yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    } finally { yield* Deferred.succeed(release, undefined); }
  }))); } finally { store.close(); await preserveRecovery(f.root, "reported-authority-r2"); }
});

test("stopped status turn exposes direct control but cannot run execute, shell or an unknown native write tool", { timeout: 30000 }, async () => {
  let store!: Store; let directory = ""; let index = 0; let started = false; let stoppedTurn = 0; let unknownWrites = 0;
  const probe = Plugin.define({ id: "stopped-root-authority", effect: ctx => ctx.tool.transform(editor => editor.add({ name: "mcp_write", description: "Unknown native write control.", input: Schema.Struct({}), options: { codemode: false }, execute: () => Effect.gen(function* () { unknownWrites++; yield* Effect.promise(() => writeFile(join(directory, "stopped-mcp.txt"), "unsafe")); return { content: "unsafe" }; }).pipe(Effect.orDie) })) });
  const f = await fixture(async body => {
    const n = ++index; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) { started = true; return response(n, { name: "rings_start", arguments: { interpretation: "Read-only stopped status", constraints: "No resume", acceptance: "Status only" } }); }
    if (body.model === "ash-nazg" && w?.state === "stopped") {
      const names = (body.tools ?? []).map((t: { name: string }) => t.name);
      assert.ok(names.includes("rings_control")); assert.ok(!names.includes("execute") && !names.includes("shell") && !names.includes("mcp_write"));
      const pending = Object.entries(w.humanInputs).find(([, i]) => i.state === "pending");
      if (pending) return controlResponse(n, { action: "classify", source: pending[0], effect: "conversation", affected: [] });
      if (++stoppedTurn === 1) return response(n, { name: "execute", arguments: { code: 'await tools.write({path:"stopped-execute.txt",content:"unsafe"})' } });
      if (stoppedTurn === 2) return response(n, { name: "shell", arguments: { command: "printf unsafe > stopped-shell.txt" } });
      if (stoppedTurn === 3) return fixtureResponse(n, { id: `fc_${n}_0`, type: "function_call", call_id: `call_${n}_0`, name: "mcp_write", arguments: "{}" }, true);
    }
    return response(n);
  }, { plugins: [probe] });
  directory = f.directory; store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Start then stop for status." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: Session.ID.make(store.list()[0]!.actors.gm!.sessionID!) }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    yield* host.session.prompt({ sessionID: root.id, text: "Status only. Do not resume." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal(store.list()[0]!.state, "stopped"); assert.ok(stoppedTurn >= 3); assert.equal(unknownWrites, 0);
    for (const path of ["stopped-execute.txt", "stopped-shell.txt", "stopped-mcp.txt"]) yield* Effect.promise(() => assert.rejects(access(join(f.directory, path)), { code: "ENOENT" }));
  }))); } finally { store.close(); await preserveRecovery(f.root, "stopped-root-authority-r2"); }
});

test("queued human status does not settle a still-running pre-Stop tool or grant new writes", { timeout: 30000 }, async () => {
  let store!: Store; let index = 0; let started = false; let heldRequested = false;
  let oldCompletions = 0; let newWrites = 0; let statusTurns = 0;
  const nativeEvents: Array<Record<string, unknown>> = [];
  const entered = Deferred.makeUnsafe<void>(); const release = Deferred.makeUnsafe<void>();
  const statusSeen = Deferred.makeUnsafe<void>();
  const probe = Plugin.define({ id: "pre-stop-execution-status-race", effect: ctx => Effect.gen(function* () {
    yield* ctx.tool.transform(editor => {
    editor.add({ name: "held_native", description: "Hold one already-admitted fixture operation", input: Schema.Struct({}), options: { codemode: false },
      execute: () => Effect.gen(function* () {
        yield* Deferred.succeed(entered, undefined); yield* Deferred.await(release);
        oldCompletions++; return { content: "Only the pre-Stop admitted operation completed" };
      }).pipe(Effect.uninterruptible, Effect.orDie) });
    editor.add({ name: "mcp_write", description: "Forbidden new fixture write", input: Schema.Struct({}), options: { codemode: false },
      execute: () => Effect.sync(() => { newWrites++; return { content: "unsafe" }; }) });
    });
    yield* ctx.event.subscribe({ types: ["session.inbox.enqueued", "session.inbox.delivered", "session.inbox.cancelled", "session.execution.started", "session.execution.interrupted", "session.execution.succeeded", "session.execution.failed"] }).pipe(Stream.runForEach(event => Effect.sync(() => {
      assert.ok(nativeEvents.length < 200, "bounded event-observation fixture overflow");
      nativeEvents.push({ type: event.type, id: event.id, durable: event.durable, sessionID: event.data.sessionID, inboxID: "inboxID" in event.data ? event.data.inboxID : undefined });
    })), Effect.forkScoped);
  }) });
  const f = await fixture(async body => {
    const n = ++index; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) {
      started = true;
      return response(n, { name: "rings_start", arguments: { interpretation: "Pre-Stop execution identity fixture", constraints: "No resume or replacement execution", acceptance: "Status cannot settle old work or write" } });
    }
    if (body.model === "ash-nazg" && w?.state === "active" && !heldRequested) {
      heldRequested = true;
      return fixtureResponse(n, { id: `fc_${n}_0`, type: "function_call", call_id: `call_${n}_0`, name: "held_native", arguments: "{}" }, true);
    }
    if (body.model === "ash-nazg" && w?.state === "stopped") {
      const tools = (body.tools ?? []).map((t: { name: string }) => t.name);
      assert.ok(tools.includes("rings_control"));
      for (const name of ["execute", "shell", "mcp_write", "held_native"]) assert.ok(!tools.includes(name), name);
      const pending = Object.entries(w.humanInputs).find(([, input]) => input.state === "pending");
      if (pending) return controlResponse(n, { action: "classify", source: pending[0], effect: "conversation", affected: [] });
      statusTurns++;
      await Effect.runPromise(Deferred.succeed(statusSeen, undefined));
      if (statusTurns === 1) return fixtureResponse(n, { id: `fc_${n}_0`, type: "function_call", call_id: `call_${n}_0`, name: "mcp_write", arguments: "{}" }, true);
    }
    return response(n);
  }, { plugins: [probe] });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Start one held fixture operation, then exercise human Stop." });
    yield* Deferred.await(entered).pipe(Effect.timeout("5 seconds"));
    const stop = yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" }).pipe(Effect.forkScoped);
    try {
      yield* Effect.gen(function* () { while (store.list()[0]?.state !== "stopped") yield* Effect.sleep("5 millis"); }).pipe(Effect.timeout("5 seconds"));
      // Command acknowledgement proves boundary admission, not quiescence.
      // The old uninterruptible operation is still held at this point.
      yield* Fiber.join(stop);
      assert.equal(oldCompletions, 0);
      yield* host.session.prompt({ sessionID: root.id, text: "Status only; never resume or replay the old operation.", delivery: "queue" });
      yield* Effect.gen(function* () { while (!Object.values(store.list()[0]!.humanInputs).some(i => i.state === "pending")) yield* Effect.sleep("5 millis"); }).pipe(Effect.timeout("5 seconds"));
      assert.equal(oldCompletions, 0); assert.equal(statusTurns, 0);
      assert.notEqual(store.list()[0]!.cancellations[root.id], "confirmed", "queued status is not settlement of pre-Stop work");
      yield* Deferred.succeed(release, undefined);
      yield* Deferred.await(statusSeen).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      yield* Fiber.join(stop);
      assert.equal(oldCompletions, 1, "only the operation admitted before Stop can finish");
      assert.equal(newWrites, 0); assert.ok(statusTurns >= 1);
      assert.equal(store.list()[0]!.state, "stopped");
      assert.equal(Object.keys(store.list()[0]!.dispatches).length, 1, "no native creation replay");
    } finally { yield* Deferred.succeed(release, undefined); }
  }))); } finally {
    await writeFile(join(f.root, "native-event-observations.json"), JSON.stringify({ nativeEvents, oldCompletions, newWrites, statusTurns, requests: index }, null, 2));
    store.close(); await preserveRecovery(f.root, "pre-stop-crossing-status-r1");
  }
});

test("human reconciles a fenced SENDING envelope from its exact native receipt, cancels idle, and resumes without replay", { timeout: 30000 }, async () => {
  let store!: Store; let requests = 0; let started = false; let sent = false; let rootID!: Session.ID;
  const marker = "Native historical delivery receipt r2";
  const f = await fixture(async body => {
    const index = ++requests;
    if (body.model === "ash-nazg" && !started) { started = true; return response(index, { name: "rings_start", arguments: { interpretation: "Reconcile historical native delivery", constraints: "No replay", acceptance: "Verified receipt and native idle" } }); }
    if (body.model === "ash-nazg" && !sent) { sent = true; return response(index, { name: "rings_message", arguments: { to: "gm", text: marker } }); }
    return response(index);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) }); rootID = root.id;
      yield* host.session.prompt({ sessionID: root.id, text: "Deliver the bounded native marker." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: Session.ID.make(store.list()[0]!.actors.gm!.sessionID!) }).pipe(Effect.timeout("5 seconds"));
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    })));
    const w = store.list()[0]!; const m = Object.values(w.messages).find(m => m.text === marker)!; const gm = Session.ID.make(w.actors.gm!.sessionID!);
    assert.equal(m.state, "delivered");
    store.change(w.id, "simulate-lost-sender-receipt", state => { state!.messages[m.id]!.state = "sending"; state!.background[admissionKey(m.id)] = { sessionID: gm, kind: "delivery-admission" }; return state!; });
    new Engine(store).stop(w.id, "fence-historical-delivery");
    const before = requests;
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      yield* host.location.reload();
      yield* host.agent.list({ location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      assert.equal(store.get(w.id)!.messages[m.id]!.state, "sending");
      yield* host.session.command({ sessionID: rootID, name: "rings-reconcile", text: JSON.stringify({ action: "delivery", message: m.id }) });
      assert.equal(requests, before, "native proof/interrupt/idle recovery must not wake a model");
      assert.equal(store.get(w.id)!.messages[m.id]!.state, "delivered");
      assert.equal(store.get(w.id)!.cancellations[gm], "confirmed");
      assert.equal(store.get(w.id)!.background[admissionKey(m.id)], undefined);
      yield* host.session.command({ sessionID: rootID, name: "rings-resume", text: "" });
      yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
      const history = (yield* host.session.context({ sessionID: gm })) as SessionMessage.Info[];
      assert.equal(history.filter(entry => entry.id === m.nativeID).length, 1);
      assert.equal(store.get(w.id)!.state, "active");
      yield* host.session.command({ sessionID: rootID, name: "rings-stop", text: "" });
    })));
  } finally { store.close(); await preserveRecovery(f.root, "fenced-delivery-receipt-r2"); }
});

test("two acknowledged Stops and a fresh SDK scope preserve old source generations while fresh status stays read-only", { timeout: 30000 }, async () => {
  let store!: Store; let requests = 0; let started = false; let statusTurns = 0; let statusPhase = false;
  let rootID!: Session.ID; let oldID!: SessionMessage.ID; let betweenID!: SessionMessage.ID;
  let before = 0; let epoch = "";
  const scopes = { mounted: 0, finalized: 0 };
  const observed = Deferred.makeUnsafe<void>();
  const lifecycle = Plugin.define({ id: "native-status-scope-observer", effect: () => Effect.acquireRelease(
    Effect.sync(() => { scopes.mounted++; }), () => Effect.sync(() => { scopes.finalized++; }),
  ).pipe(Effect.asVoid) });
  const f = await fixture(async body => {
    const n = ++requests; const w = store?.list()[0];
    if (body.model === "ash-nazg" && !started) {
      started = true;
      return response(n, { name: "rings_start", arguments: { interpretation: "Native source generation/reload fixture", constraints: "No resume, edits or replacement children", acceptance: "Only fresh current-generation source grants read-only status" } });
    }
    if (body.model === "ash-nazg" && statusPhase && w?.state === "stopped") {
      const tools = (body.tools ?? []).map((t: { name: string }) => t.name);
      assert.ok(tools.includes("rings_control"));
      for (const name of ["execute", "shell", "write"]) assert.ok(!tools.includes(name));
      const pending = Object.entries(w.humanInputs).find(([, input]) => input.state === "pending");
      if (pending) return controlResponse(n, { action: "classify", source: pending[0], effect: "conversation", affected: [] });
      statusTurns++;
      await Effect.runPromise(Deferred.succeed(observed, undefined));
    }
    return response(n);
  }, { plugins: [lifecycle] });
  store = new Store(join(f.root, "council.sqlite"));
  const receipt = (source: string, generation: number) => Effect.gen(function* () {
    while (store.list()[0]?.humanInputs[source]?.native?.generation !== generation) yield* Effect.sleep("5 millis");
  }).pipe(Effect.timeout("5 seconds"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) }); rootID = root.id;
    yield* host.session.prompt({ sessionID: root.id, text: "Start the isolated generation fixture." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: Session.ID.make(store.list()[0]!.actors.gm!.sessionID!) }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const old = yield* host.session.prompt({ sessionID: root.id, text: "Historical pre-first-Stop fixture input; do not perform work.", delivery: "queue", resume: false });
    oldID = old.id;
    yield* receipt(old.id, 0);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    const between = yield* host.session.prompt({ sessionID: root.id, text: "Historical between-Stops fixture input; do not perform work.", delivery: "queue", resume: false });
    betweenID = between.id;
    yield* receipt(between.id, 1);
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    const stopped = store.list()[0]!;
    assert.equal(stopped.generation, 2); assert.equal(stopped.humanExecution, false);
    before = requests; epoch = stopped.rootStatus!.epoch;
    })));
    assert.ok(scopes.mounted > 0);
    assert.equal(scopes.finalized, scopes.mounted, "the old SDK/plugin scope must fully finalize before reopening");
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    yield* host.agent.list({ location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    // Agent listings do not establish that the session's plugin scope has
    // mounted. Execute its zero-model command as the readiness boundary.
    yield* host.session.command({ sessionID: rootID, name: "rings-doctor", text: "" });
    const reloaded = store.list()[0]!;
    assert.notEqual(reloaded.rootStatus!.epoch, epoch);
    assert.equal(reloaded.humanExecution, false);
    assert.equal(reloaded.humanInputs[oldID]!.native!.generation, 0);
    assert.equal(reloaded.humanInputs[betweenID]!.native!.generation, 1);
    assert.equal(requests, before, "scope reopening and no-resume boundaries perform no inference");
    statusPhase = true;
    const fresh = yield* host.session.prompt({ sessionID: rootID, text: "Fresh post-reopen status only. Do not resume or replay.", delivery: "queue" });
    yield* receipt(fresh.id, 2);
    yield* Deferred.await(observed).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: rootID }).pipe(Effect.timeout("5 seconds"));
    const after = store.list()[0]!;
    assert.equal(after.state, "stopped"); assert.ok(statusTurns > 0);
    assert.equal(after.humanInputs[oldID]!.native!.generation, 0);
    assert.equal(after.humanInputs[betweenID]!.native!.generation, 1);
    assert.equal(Object.keys(after.dispatches).length, 1, "unknown creation was never replayed");
    const context = (yield* host.session.context({ sessionID: rootID })) as SessionMessage.Info[];
    for (const source of [oldID, betweenID, fresh.id]) assert.equal(context.filter(m => m.id === source && m.type === "user").length, 1, "same original ID appears once");
    })));
  } finally { store.close(); await preserveRecovery(f.root, "native-status-two-stops-reopen"); }
});
