import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Deferred, Effect, Schema, Stream, type Scope } from "effect";
import type { SessionMessage } from "@opencode/schema/session-message";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import { Plugin } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Session } from "@opencode/schema/session";
import { fixture, ownerAgent, response, roleModel } from "./fixture.js";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";

test("one native Ash dialog persists an answer while GM accepts unrelated work and rejects dependent edits", { timeout: 40000 }, async () => {
  let store!: Store, started = false, calls = 0, gmProbe = 0, askStage = 0;
  let sent = false, attemptedDependent = false, forms = 0, deniedRaw = false, deniedChild = false, deniedDependent = false;
  let joinNative: (sid: string) => Promise<void> = async () => {};
  const independent = Deferred.makeUnsafe<void>(), ready = Deferred.makeUnsafe<void>(), finished = Deferred.makeUnsafe<void>();
  const probe = Plugin.define({ id: "autonomous-native-probe", effect: ctx => Effect.gen(function* () {
    yield* ctx.tool.transform(editor => editor.add({
      name: "probe_raw_question", description: "Try forbidden native question through actual tool hooks", input: Schema.Struct({}),
      execute: (_, c) => c.tool.call("question", { questions: [{ header: "Forbidden", question: "Duplicate?", options: [{ label: "Yes", description: "Forbidden" }] }] }),
    }));
    yield* ctx.tool.hook("execute.after", event => Effect.sync(() => {
      const text = JSON.stringify(event.status === "error" ? event.error : event.result);
      if (event.tool === "probe_raw_question" && /One human interface/.test(text)) deniedRaw = true;
      if (event.tool === "rings_decision_ask" && /Role game-master/.test(text)) deniedChild = true;
      if (event.tool === "rings_assign" && /Decision .*not resolved/.test(text)) deniedDependent = true;
    }));
  }) });
  const f = await fixture(async body => {
    assert.ok(++calls < 65, "Unexpected question loop");
    const w = store?.list()[0];
    const call = (name: string, args: unknown) => response(calls, { name, arguments: args });
    if (body.model === "ash-nazg" && !started) { started = true; return call("rings_start", { interpretation: "Decision-bound execution", constraints: "Bounded native fixture", acceptance: "One answer; unrelated work continues" }); }
    if (!w) return response(calls);
    const d = w.coordination?.decisions["decision-criterion"], v = d?.versions.at(-1);
    if (body.model === "ash-nazg" && d) {
      if (askStage === 0) { askStage++; return call("rings_decision_ask", { decision: d.id, version: 1 }); }
      if (v?.status === "resolved" && askStage === 1) { askStage++; return call("rings_decision_ask", { decision: d.id, version: 1 }); }
      if (v?.status === "resolved" && askStage === 2) Effect.runSync(Deferred.succeed(finished, undefined));
    }
    if (body.model === "rings-game-master") {
      if (gmProbe++ === 0) return call("probe_raw_question", {});
      if (gmProbe === 2) return call("rings_decision_ask", { decision: "decision-criterion", version: 1 });
      if (!Object.keys(w.reviews).length) return call("rings_plan", { milestone: "plan", artifact: "plan", question: "Independent verification and a human criterion" });
      if (!d) return call("rings_decision_open", { key: "criterion", question: "Which exact criterion?", owner: "human", reason: "Explicitly reserved by fixture human", paths: ["docs/protocol.md"], options: [{ label: "Comprehension", description: "No blocking defect" }, { label: "Literal", description: "No glitch" }] });
      if (!sent) { sent = true; return call("rings_message", { to: "ash", text: "Ask the one registered decision-criterion through decision_ask. GM will handle independent verification." }); }
      if (!attemptedDependent) { attemptedDependent = true; return call("rings_assign", { role: "worker", objective: "Premature dependent edit", boundaries: "Only protocol", acceptance: "Edited", dependencies: [], writes: ["docs/protocol.md"], decisions: [{ decision: d.id, version: 1 }] }); }
      const t = Object.values(w.assignments)[0];
      if (!t) return call("rings_assign", { role: "worker", objective: "Independent read", boundaries: "Read only", acceptance: "Observed file", dependencies: [], writes: [] });
      if (t.state === "reported") { await joinNative(w.actors[t.actor]!.sessionID!); return call("rings_accept_assignment", { assignment: t.id }); }
      if (t.state === "accepted") Effect.runSync(Deferred.succeed(independent, undefined));
    }
    if (body.model === "rings-worker") {
      const t = Object.values(w.assignments)[0]!;
      const e = Object.values(w.evidence).find(e => e.reporter === t.actor);
      if (!e) return call("rings_evidence", { artifact: "user-notes.txt", identity: "independent", method: "Fixture observation", result: "pass", behavior: "Independent check completes while question remains pending", limits: "Scripted native scheduling fixture" });
      if (t.state === "running") return call("rings_result", { assignment: t.id, report: "Independent check passed", evidence: [e.id] });
    }
    return response(calls);
  }, { plugins: [probe] });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    joinNative = sid => Effect.runPromise(host.session.wait({ sessionID: Session.ID.make(sid) }).pipe(Effect.timeout("5 seconds")));
    yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
      if (event.type === "server.connected") yield* Deferred.succeed(ready, undefined);
      if (event.type === "form.created") {
        forms++;
        assert.equal(forms, 1, "No child, raw, or duplicate question may open a dialog");
        yield* Deferred.await(independent).pipe(Effect.timeout("15 seconds"));
        const w = store.list()[0]!;
        assert.equal(w.coordination!.decisions["decision-criterion"]!.versions[0]!.status, "asking");
        assert.equal(Object.values(w.assignments)[0]!.state, "accepted");
        yield* host.session.form.reply({ sessionID: event.data.form.sessionID, formID: event.data.form.id, answer: { q0: "Comprehension" } });
      }
    })), Effect.forkScoped);
    yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Exercise one reserved human criterion and independent verification." });
    yield* Deferred.await(finished).pipe(Effect.timeout("25 seconds"), Effect.tapError(() => Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      console.log("QUESTION_FIXTURE_STATE", JSON.stringify({ root: f.root, forms, calls, deniedRaw, deniedChild, deniedDependent, askStage, council: store.list()[0] }));
      for (const session of (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[]) {
        const history: readonly SessionMessage.Info[] = yield* host.session.context({ sessionID: session.id });
        console.log("QUESTION_NATIVE_HISTORY", session.agent, JSON.stringify(history.filter(m => m.type === "assistant").map(m => ({ id: m.id, content: m.content.filter(p => p.type === "tool") }))));
      }
    })));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!, resolution = w.coordination!.decisions["decision-criterion"]!.versions[0]!;
    assert.equal(resolution.answer, "Comprehension");
    assert.equal(resolution.receipt!.sessionID, root.id);
    assert.equal(forms, 1); assert.ok(deniedRaw && deniedChild && deniedDependent, JSON.stringify({ deniedRaw, deniedChild, deniedDependent }));
    assert.equal(Object.keys(w.humanInputs).length, 0, "A question answer is not an unclassified inbox correction");
    console.log(JSON.stringify({ contract: "native-decision-isolation", forms, calls, deniedRaw, deniedChild, deniedDependent, receipt: resolution.receipt }));
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); }
});

test("a GM-originated ambiguity reaches one fresh native Wizard and resolves without a human dialog", { timeout: 30000 }, async () => {
  let store!: Store, count = 0, started = false, dialogs = 0;
  const done = Deferred.makeUnsafe<void>();
  const f = await fixture(async body => {
    assert.ok(++count < 65, "Unexpected Wizard loop");
    const w = store?.list()[0], call = (name: string, args: unknown) => response(count, { name, arguments: args });
    if (body.model === "ash-nazg" && !started) { started = true; return call("rings_start", { interpretation: "Resolve delegated checker ambiguity", constraints: "Read only", acceptance: "Supported Wizard resolution without asking human" }); }
    if (!w) return response(count);
    const d = w.coordination?.decisions["decision-checker"], c = Object.values(w.concerns)[0], t = Object.values(w.assignments)[0];
    if (body.model === "rings-game-master") {
      if (!Object.keys(w.reviews).length) return call("rings_plan", { milestone: "plan", artifact: "wizard-plan", question: "Resolve a bounded checker ambiguity" });
      if (!d) return call("rings_decision_open", { key: "checker", question: "Which checker matches the declared contract?", owner: "wizard", reason: "Execution ambiguity within delegated objective", paths: [], options: [] });
      if (!c) return call("rings_investigate", { property: "correctness", claim: "Which checker applies?", evidence: [], resolution: "Inspect fixture source", reopen: "New source evidence", kind: "investigation", decision: { decision: d.id, version: 1 } });
      if (!t) return call("rings_assign", { role: "wizard", objective: "Investigate checker source independently", boundaries: "Read only", acceptance: "Observed recommendation and limits", dependencies: [], writes: [], dispute: c.id });
      if (t.state === "reported") return call("rings_accept_assignment", { assignment: t.id });
      if (t.state === "accepted" && c.disposition === "unresolved") return call("rings_disposition", { concern: c.id, disposition: "evidence", rationale: "Adopt the observed checker recommendation; no human choice needed" });
      if (c.disposition === "evidence" && d.versions[0]!.status !== "resolved") return call("rings_decision_resolve", { decision: d.id, version: 1, answer: "Declared checker", rationale: "Accepted Wizard evidence establishes declared version" });
      if (d.versions[0]!.status === "resolved") Effect.runSync(Deferred.succeed(done, undefined));
    }
    if (body.model === "rings-wizard") {
      const e = Object.values(w.evidence).find(e => e.reporter === t!.actor);
      if (!e) return call("rings_evidence", { artifact: "fixture", identity: "checker-v1", method: "Scripted source observation", result: "pass", behavior: "Declared checker selected", limits: "Native integration fixture, not model judgment" });
      if (t!.state === "running") return call("rings_result", { assignment: t!.id, report: "Use declared checker; new contract changes recommendation", evidence: [e.id] });
    }
    return response(count);
  });
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    yield* host.event.subscribe().pipe(Stream.runForEach((e: OpenCodeEvent) => Effect.sync(() => { if (e.type === "form.created") dialogs++; })), Effect.forkScoped);
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Use GM and a Wizard to resolve the delegated ambiguity; do not ask me." });
    yield* Deferred.await(done).pipe(Effect.timeout("20 seconds"));
    assert.equal(dialogs, 0);
    const w = store.list()[0]!;
    assert.equal(Object.values(w.actors).filter(a => a.role === "wizard").length, 1);
    assert.equal(w.coordination!.decisions["decision-checker"]!.versions[0]!.answer, "Declared checker");
    assert.equal(Object.values(w.assignments)[0]!.state, "accepted");
    console.log(JSON.stringify({ contract: "native-gm-wizard-decision", dialogs, count }));
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); }
});


test("native stopped-root upgrade imports an existing answer and survives SDK reload without asking or replacing the session", { timeout: 30000 }, async () => {
  let calls = 0, forms = 0;
  const f = await fixture(async () => {
    calls++;
    return calls === 1 ? response(calls, { name: "question", arguments: { questions: [{
      header: "Legacy final criterion", question: "This answer replaces both earlier choices. Which rule?",
      options: [{ label: "Comprehension", description: "No blocking defect" }, { label: "Literal", description: "No glitch" }],
    }] } }) : response(calls);
  });
  const store = new Store(join(f.root, "council.sqlite"));
  let rootID!: Session.ID, workflow = "", nativeMessage = "", nativeCall = "", beforeCalls = 0;
  let actors: unknown;
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const ready = Deferred.makeUnsafe<void>();
      yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
        if (event.type === "server.connected") yield* Deferred.succeed(ready, undefined);
        if (event.type === "form.created") {
          forms++;
          yield* host.session.form.reply({ sessionID: event.data.form.sessionID, formID: event.data.form.id, answer: { q0: "Comprehension" } });
        }
      })), Effect.forkScoped);
      yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      rootID = root.id;
      yield* host.session.prompt({ sessionID: root.id, text: "Legacy native question fixture; retain my explicit answer." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
      const history: readonly SessionMessage.Info[] = yield* host.session.context({ sessionID: root.id });
      const user = history.find(m => m.type === "user")!;
      const message = history.find(m => m.type === "assistant" && m.content.some(p => p.type === "tool" && p.name === "question"))!;
      assert.equal(message.type, "assistant");
      if (message.type !== "assistant") throw new Error("Missing native question");
      const part = message.content.find(p => p.type === "tool" && p.name === "question")!;
      assert.equal(part.type, "tool");
      if (part.type !== "tool") throw new Error("Missing tool part");
      nativeMessage = message.id; nativeCall = part.id;
      const engine = new Engine(store);
      const seeded = engine.start(root.id, f.directory, { source: user.id, text: "Continue existing work", interpretation: "Keep same root", constraints: "No reset", acceptance: "Recover native answer" }, "seed-existing");
      workflow = seeded.id; actors = seeded.actors;
      store.change(workflow, "fixture-old-contract", w => { delete w!.coordination; return w!; });
      yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
      const retained = store.events(workflow);
      yield* host.session.command({ sessionID: root.id, name: "rings-upgrade", text: "" });
      assert.equal(store.get(workflow)!.coordination?.version, 1, JSON.stringify((yield* host.session.get({ sessionID: root.id })).metadata?.commandOutcomes));
      yield* host.session.command({ sessionID: root.id, name: "rings-decision-import", text: JSON.stringify({ key: "criterion", message: nativeMessage, call: nativeCall, reason: "Exact explicit superseding native human answer", paths: ["docs/protocol.md"] }) });
      const w = store.get(workflow)!;
      assert.equal(w.coordination!.decisions["decision-criterion"]?.versions[0]?.answer, "Comprehension", JSON.stringify((yield* host.session.get({ sessionID: root.id })).metadata?.commandOutcomes));
      assert.deepEqual(w.actors, actors);
      assert.deepEqual(store.events(workflow).slice(0, retained.length), retained);
      assert.equal(w.state, "stopped"); assert.equal(forms, 1);
      beforeCalls = calls;
    })));
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.get({ sessionID: rootID });
      assert.equal(root.id, rootID);
      yield* host.session.command({ sessionID: root.id, name: "rings-council", text: "" });
      const w = store.get(workflow)!;
      assert.equal(w.state, "stopped"); assert.deepEqual(w.actors, actors);
      assert.equal(w.coordination!.decisions["decision-criterion"]!.versions[0]!.receipt!.messageID, nativeMessage);
      assert.equal(calls, beforeCalls, "Inspection/reload/import never requests another model turn or question");
      assert.equal(forms, 1);
      assert.deepEqual(store.replay(workflow), w);
      console.log(JSON.stringify({ contract: "native-original-root-upgrade-reload", root: rootID, workflow, calls, forms, nativeMessage, nativeCall, stopped: true }));
    })));
  } finally { store.close(); }
});
