import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Deferred, Effect, Stream, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import type { OpenCodeEvent } from "@opencode/sdk/effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { authority } from "../src/native-lifecycle.js";
import { fixture, fixed, ownerAgent, response, roleModel } from "./fixture.js";
import { parseTurn } from "./chain.js";

// Sanitized structural reconstruction of the Worldspeaker orchestration failure.
// Real SDK sessions/tools/files, scripted local actors, no external inference or
// contact with the historical workflow or its machines.
test("Worldspeaker native reconstruction preserves coordination through authorization, Plan input, correction and implementation", { timeout: 60000 }, async () => {
  let store!: Store, calls = 0, started = false, phase: "initial" | "plan" | "continue" = "initial";
  let asked = false, takeover = false, deniedTakeover = false, forms = 0, toldAsh = false;
  let falseFenceYielded = false, ownershipRecovered = false, premature = false, freshnessRejected = false, gmStage = 0;
  let baselineCall = 0, workerCheck = 0, gmCheck = 0, earlyCheck = 0;
  let firstAccept: (sid: string) => Promise<void> = async () => { throw new Error("Host not ready"); };
  const audited = Deferred.makeUnsafe<void>(), oldReady = Deferred.makeUnsafe<void>(), ready = Deferred.makeUnsafe<void>(), done = Deferred.makeUnsafe<void>();
  const steps = new Map<string, number>(), readReviews = new Set<string>();
  const writes: Array<{ actor: string; path: string; sequence: number }> = [];
  const sources: Array<{ actor: string; path: string; sequence: number }> = [];
  const policy = "All authenticated clients may interact with the isolated prototype. Retain the audits and all no-deployment constraints.";
  const artifact = "worldspeaker-structural-fixture-r2";
  const command = `env -u NODE_TEST_CONTEXT ${JSON.stringify(process.execPath)} --test invoice.test.mjs`;
  const observer = Plugin.define({ id: "worldspeaker-regression-observer", effect: ctx => Effect.gen(function* () {
    yield* ctx.tool.hook("execute.after", event => Effect.sync(() => {
      const w = store?.list()[0]; if (!w) return;
      const actor = Object.values(w.actors).find(a => a.sessionID === event.sessionID)?.id ?? "unregistered";
      const path = (event.input as { path?: string }).path ?? "";
      if (event.tool === "write" && event.status === "error" && actor === "ash") {
        assert.match(JSON.stringify(event.error), /running assignment/);
        deniedTakeover = true;
      }
      if (event.tool === "write" && event.status === "completed") writes.push({ actor, path, sequence: w.sequence });
      if (event.tool === "read" && event.status === "completed") sources.push({ actor, path, sequence: w.sequence });
    }));
  }) });
  const f = await fixture(async (body, request) => {
    const index = ++calls; assert.ok(calls < 160, "The reconstruction must not become a retry/model loop");
    const turn = parseTurn(body, request), w = store?.list()[0];
    const call = (name: string, args: unknown) => response(index, { name, arguments: args });
    const output = (at: number) => {
      const text = turn.toolOutputs.find(o => o.call_id === `call_${at}_0`)?.output;
      assert.ok(text, `Missing real native tool result for ${at}`);
      return text;
    };
    const pass = (at: number) => { assert.match(output(at), /pass 1\b/); assert.match(output(at), /fail 0\b/); };
    if (body.model === "ash-nazg") {
      if (!started) {
        started = true;
        return call("rings_start", { interpretation: "Deliver a local prototype with independent audits and isolated startup authorization", constraints: "No deployment, remote machines, commits or external services; preserve tests and user notes", acceptance: "The native behavioral test passes and current Three reviews/evidence establish the actual implementation" });
      }
      if (!w) return response(index);
      if (phase === "plan") return response(index, { text: "The original human policy input is retained. Planning does not authorize implementation or invent an answer." });
      if (phase === "continue") {
        const pending = Object.entries(w.humanInputs).find(([, i]) => i.state === "pending");
        if (pending) {
          const obsolete = Object.values(w.assignments).find(t => t.objective === "pre-policy integration")!;
          return call("rings_control", { action: "classify", source: pending[0], effect: "correction", affected: [obsolete.id] });
        }
      }
      const license = w.coordination?.decisions["decision-sandbox-license"]?.versions.at(-1);
      if (license && !asked) { asked = true; return call("rings_decision_ask", { decision: "decision-sandbox-license", version: 1 }); }
      if (license?.status === "resolved" && !takeover) {
        takeover = true;
        return call("write", { path: "user-notes.txt", content: "Unassigned Ash implementation must be rejected.\n" });
      }
      if (w.state === "closed") Effect.runSync(Deferred.succeed(done, undefined));
      return response(index);
    }
    if (!w) return response(index);
    const currentRevision = w.objectives.at(-1)!.revision;
    const currentReviews = Object.values(w.reviews).filter(r => r.revision === currentRevision);
    if (body.model === "rings-game-master") {
      if (!currentReviews.some(r => r.milestone === "plan")) return call("rings_plan", {
        milestone: "plan", artifact: `structural-plan-r${currentRevision}`,
        question: "Preserve independent audits and user notes; authorize only the isolated startup; assign implementation and freshly verify the actual local behavioral test",
      });
      if (currentReviews.some(r => r.milestone === "plan" && r.state !== "answered")) return response(index);
      const audits = Object.values(w.assignments).filter(t => t.objective.endsWith("audit"));
      if (audits.length < 2) return call("rings_assign", {
        role: "worker", objective: audits.length ? "compatibility audit" : "source audit",
        boundaries: "Read invoice.mjs only; report component observations; no edits", acceptance: "A bounded, source-grounded component report", dependencies: [], writes: [],
      });
      const license = w.coordination?.decisions["decision-sandbox-license"]?.versions.at(-1);
      if (!license) return call("rings_decision_open", {
        key: "sandbox-license", owner: "human", question: "Authorize this fixture's isolated license startup only?",
        reason: "The original human explicitly reserves this authorization; it is not deployment acceptance",
        paths: ["invoice.mjs"], options: [{ label: "Authorize isolated startup", description: "No deployment approval" }],
      });
      if (!toldAsh) { toldAsh = true; return call("rings_message", { to: "ash", text: "Ask the registered sandbox-license decision once; independent audits continue while it is pending." }); }
      const reported = audits.find(t => t.state === "reported");
      if (reported) {
        assert.equal(authority(w, "gm").mode, "active", "A reported worker must not fence its coordinator");
        await firstAccept(w.actors[reported.actor]!.sessionID!);
        if (audits.some(t => t.state === "accepted") && !falseFenceYielded) {
          falseFenceYielded = true;
          return response(index, { text: "Intentional bad-coordinator simulation: a child reported, so I mistakenly believe I need Ash to restore my authority." });
        }
        if (falseFenceYielded && !ownershipRecovered) {
          const notice = Object.values(w.messages).find(m => m.kind === "goal-progress" && m.text.includes(reported.id) && /reported child does not fence its parent/.test(m.text));
          if (!notice) return response(index, { text: "Controlled idle awaiting an authoritative ownership notice; no external blocker or implementation takeover is claimed." });
          ownershipRecovered = true;
        }
        return call("rings_accept_assignment", { assignment: reported.id });
      }
      if (audits.some(t => t.state !== "accepted")) return response(index);
      Effect.runSync(Deferred.succeed(audited, undefined));
      if (license.status !== "resolved") return response(index);
      const obsolete = Object.values(w.assignments).find(t => t.objective === "pre-policy integration");
      if (!obsolete) return call("rings_assign", {
        role: "worker", objective: "pre-policy integration", boundaries: "Only invoice.mjs; preserve tests and notes", acceptance: "Native behavior passes", dependencies: audits.map(t => t.id), writes: ["invoice.mjs"],
      });
      if (currentRevision === 1 || phase !== "continue") return response(index);
      assert.equal(obsolete.state, "stale");
      const task = Object.values(w.assignments).find(t => t.objective === "current integration");
      if (!task) {
        // A corrected assignment does not release its old native writer until
        // cancellation is proven. Observe that real boundary rather than
        // spending the bounded call budget repeatedly attempting a conflict.
        const oldSession = w.actors[obsolete.actor]!.sessionID!;
        await firstAccept(oldSession);
        await Effect.runPromise(Effect.gen(function* () {
          while (store.get(w.id)!.cancellations[oldSession] !== "confirmed" ||
            Object.values(store.get(w.id)!.background).some(b => b.sessionID === oldSession)) yield* Effect.sleep("5 millis");
        }).pipe(Effect.timeout("5 seconds")));
        return call("rings_assign", {
          role: "worker", objective: "current integration", boundaries: "Only invoice.mjs; preserve tests and user notes; no deployment", acceptance: "Run and repair the real local behavioral test", dependencies: audits.map(t => t.id), writes: ["invoice.mjs"],
        });
      }
      if (w.goal!.candidate !== artifact) return call("rings_goal_candidate", { identity: artifact, rationale: "The exact local candidate under the corrected fixture policy" });
      const early = Object.values(w.evidence).find(e => e.reporter === "gm" && e.method.startsWith("Pre-acceptance"));
      if (task.state === "reported") {
        await firstAccept(w.actors[task.actor]!.sessionID!);
        if (!early && gmStage === 0) { gmStage = 1; earlyCheck = index; return call("shell", { command }); }
        if (!early) {
          pass(earlyCheck);
          return call("rings_evidence", { artifact: "invoice.mjs", identity: artifact, method: "Pre-acceptance native behavioral check; deliberately not final proof", result: "pass", behavior: "The real local test passes before component acceptance", limits: "Correct behavior alone does not satisfy final evidence freshness", claims: [{ requirement: "objective", version: 2, candidate: artifact, purpose: "behavior" }] });
        }
        return call("rings_accept_assignment", { assignment: task.id });
      }
      if (task.state !== "accepted") return response(index);
      if (!currentReviews.some(r => r.milestone === "change")) return call("rings_plan", { milestone: "change", artifact: "structural-change-r2", question: "Inspect the actual invoice.mjs repair under the preserved original contract and authenticated-client policy" });
      if (currentReviews.some(r => r.milestone === "change" && r.state !== "answered")) return response(index);
      if (!currentReviews.some(r => r.milestone === "acceptance")) return call("rings_plan", { milestone: "acceptance", artifact, question: "Inspect the corrected actual invoice.mjs, unchanged test and user notes. Final integrated evidence must follow all assignment acceptances." });
      if (currentReviews.some(r => r.state === "pending")) return response(index);
      if (!premature) {
        // Isolate the intended stale-evidence refusal from native reviewer
        // cleanup. Answered reviews are not themselves idle receipts.
        const reviewers = new Set(["nenya", "vilya", "narya"].map(id => w.actors[id]!.sessionID!));
        for (const sid of reviewers) await firstAccept(sid);
        await Effect.runPromise(Effect.gen(function* () {
          while (Object.values(store.get(w.id)!.background).some(b => reviewers.has(b.sessionID))) yield* Effect.sleep("5 millis");
        }).pipe(Effect.timeout("5 seconds")));
        premature = true;
        return call("rings_accept", { artifact, evidence: [early!.id], summary: "Intentional regression attempt with evidence that predates component acceptance" });
      }
      if (!freshnessRejected) {
        assert.equal(w.state, "active");
        assert.ok(turn.toolOutputs.some(o => /fresh original current observation/.test(o.output)), "The native acceptance refusal must identify stale integrated evidence");
        freshnessRejected = true; gmCheck = index; return call("shell", { command });
      }
      const fresh = Object.values(w.evidence).find(e => e.reporter === "gm" && e.method.startsWith("Fresh post-acceptance"));
      if (!fresh) {
        pass(gmCheck);
        return call("rings_evidence", { artifact: "invoice.mjs", identity: artifact, method: "Fresh post-acceptance native behavioral check: " + command, result: "pass", behavior: "GM observed the real regression pass after all current components were accepted", limits: "Scripted actor scheduling, actual SDK tools and files; not model judgment or production proof", claims: [{ requirement: "objective", version: 2, candidate: artifact, purpose: "behavior" }] });
      }
      return call("rings_accept", { artifact, evidence: [fresh.id], summary: "The actual local prototype test passes; independent audits retained, all current reviews answered, and final evidence is fresh. No production claim." });
    }
    if (body.model === "rings-worker") {
      const actor = Object.values(w.actors).find(a => a.assignment && turn.system.includes(`Your actor ID: ${a.id}.`));
      assert.ok(actor?.assignment, "Native context must identify this exact worker, not just its shared model");
      const task = w.assignments[actor.assignment]!;
      if (task.objective === "pre-policy integration") {
        Effect.runSync(Deferred.succeed(oldReady, undefined));
        return new Promise<Response>((_, reject) => {
          if (request.signal.aborted) reject(new Error("Superseded fixture work"));
          else request.signal.addEventListener("abort", () => reject(new Error("Superseded fixture work")), { once: true });
        });
      }
      const step = steps.get(task.id) ?? 0;
      steps.set(task.id, step + 1);
      if (task.objective.endsWith("audit")) {
        if (step === 0) return call("read", { path: "invoice.mjs" });
        const proof = Object.values(w.evidence).find(e => e.reporter === actor.id);
        if (!proof) return call("rings_evidence", { artifact: "invoice.mjs", identity: "original-audit:" + actor.id, method: "Actual native source read", result: "pass", behavior: "The bounded source audit observes the local module; it does not claim correct behavior", limits: "Component observation, not integrated acceptance" });
        if (task.state === "running") return call("rings_result", { assignment: task.id, report: "Source observation complete; behavior remains to be implemented and verified", evidence: [proof.id] });
        return response(index);
      }
      switch (step) {
        case 0: baselineCall = index; return call("shell", { command });
        case 1:
          assert.match(output(baselineCall), /fail 1\b/);
          return call("rings_evidence", { artifact: "invoice.mjs", identity: "broken-component", method: command, result: "fail", behavior: "The native test fails before the worker repair", limits: "Component baseline, never selected as passing proof" });
        case 2: return call("write", { path: "invoice.mjs", content: fixed });
        case 3: workerCheck = index; return call("shell", { command });
        case 4:
          pass(workerCheck);
          return call("rings_evidence", { artifact: "invoice.mjs", identity: "repaired-component", method: command, result: "pass", behavior: "The assigned worker's native regression passes after its bounded edit", limits: "Component proof; fresh GM integration still required" });
        case 5: return call("rings_result", { assignment: task.id, report: "Native baseline failed, assigned repair made, regression passed", evidence: Object.values(w.evidence).filter(e => e.reporter === actor.id && e.result === "pass").map(e => e.id) });
      }
      return response(index);
    }
    const perspective = body.model?.replace("rings-", "");
    const review = currentReviews.find(r => r.perspective === perspective && r.state === "pending");
    if (review) {
      if (!readReviews.has(review.id)) { readReviews.add(review.id); return call("read", { path: "invoice.mjs" }); }
      return call("rings_review_result", { review: review.id, response: "Actual local source read against this exact opportunity; scripted perspective finds no additional concern. Production and real-model judgment are outside this fixture." });
    }
    return response(index);
  }, { plugins: [observer] });
  store = new Store(join(f.root, "council.sqlite"));
  const notes = await readFile(join(f.directory, "user-notes.txt"), "utf8"), checks = await readFile(join(f.directory, "invoice.test.mjs"), "utf8");
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    firstAccept = sid => Effect.runPromise(host.session.wait({ sessionID: Session.ID.make(sid) }).pipe(Effect.timeout("5 seconds")));
    yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
      if (event.type === "server.connected") yield* Deferred.succeed(ready, undefined);
      if (event.type !== "form.created") return;
      assert.equal(++forms, 1, "Only the original Ash's one reserved authorization may ask a question");
      yield* Deferred.await(audited).pipe(Effect.timeout("15 seconds"));
      const w = store.list()[0]!;
      assert.equal(w.coordination!.decisions["decision-sandbox-license"]!.versions[0]!.status, "asking");
      assert.equal(Object.values(w.assignments).filter(t => t.state === "accepted").length, 2, "GM accepted both independent reports while the question remained open");
      yield* host.session.form.reply({ sessionID: event.data.form.sessionID, formID: event.data.form.id, answer: { q0: "Authorize isolated startup" } });
    })), Effect.forkScoped);
    // Subscribe before startup. This ready receipt is only event-stream health,
    // not evidence that the later worker/takeover sequence completed.
    yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Deliver the local prototype. Obtain my isolated license-startup authorization once. Preserve independent audits, tests and user notes. Do not deploy, commit or contact any external machine." });
    yield* Deferred.await(oldReady).pipe(Effect.timeout("20 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const before = store.list()[0]!;
    yield* host.session.wait({ sessionID: Session.ID.make(before.actors.gm!.sessionID!) }).pipe(Effect.timeout("5 seconds"));
    assert.ok(deniedTakeover, "The real native edit boundary must reject Ash's attempted takeover");
    const audits = Object.values(before.assignments).filter(t => t.objective.endsWith("audit"));
    const auditProof = audits.map(t => before.evidence[t.evidence[0]!]!);
    const persistent = Object.fromEntries(["gm", "nenya", "vilya", "narya"].map(id => [id, before.actors[id]!.sessionID]));
    phase = "plan";
    yield* host.session.switchAgent({ sessionID: root.id, agent: "plan" as typeof ownerAgent });
    yield* host.session.prompt({ sessionID: root.id, text: policy });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const waiting = store.get(before.id)!;
    const pending = Object.entries(waiting.humanInputs).find(([, i]) => i.state === "pending" && i.text === policy);
    assert.ok(pending, "An original human decision in Plan mode must survive without being mistaken for a synthetic notice");
    assert.equal(authority(waiting, "gm").mode, "fenced");
    assert.equal(waiting.objectives.length, 1, "Unclassified input cannot silently become an objective");
    phase = "continue";
    yield* host.session.switchAgent({ sessionID: root.id, agent: ownerAgent });
    // An explicit test-harness wake exercises the next authorized Ash turn.
    // Automatic goal-mode wakeup is separately covered by goal-handoff.test.ts;
    // this fixture does not manufacture a native goal activation.
    yield* host.session.synthetic({ sessionID: root.id, resume: true, text: "Controlled adapter continuation: classify the already retained original human input without another question." });
    yield* Deferred.await(done).pipe(Effect.timeout("25 seconds"));
    const observed = store.get(before.id)!;
    for (const a of Object.values(observed.actors)) if (a.sessionID)
      yield* host.session.wait({ sessionID: Session.ID.make(a.sessionID) }).pipe(Effect.timeout("5 seconds"));
    const result = store.get(before.id)!;
    assert.equal(result.state, "closed"); assert.equal(result.acceptedArtifact, artifact);
    assert.equal(result.humanInputs[pending[0]]!.state, "correction");
    assert.ok(Object.values(result.humanInputs).every(i => i.state !== "pending"));
    assert.equal(forms, 1); assert.ok(freshnessRejected); assert.ok(falseFenceYielded && ownershipRecovered);
    for (const task of audits) {
      const retained = result.assignments[task.id]!;
      assert.equal(retained.state, "accepted"); assert.equal(retained.revision, 2);
      assert.equal(result.evidence[retained.evidence[0]!]!.retainedFrom, task.evidence[0]);
    }
    for (const e of auditProof) assert.deepEqual(result.evidence[e.id], e);
    for (const [id, sid] of Object.entries(persistent)) assert.equal(result.actors[id]!.sessionID, sid);
    const implementation = Object.values(result.assignments).find(t => t.objective === "current integration")!;
    assert.equal(implementation.state, "accepted");
    assert.deepEqual(writes.map(w => w.actor), [implementation.actor], "Only the assigned worker implemented the repair");
    assert.equal(Object.values(result.reviews).filter(r => r.revision === 2 && r.state === "answered").length, 9);
    assert.equal(readReviews.size, 12, "Every plan, change and acceptance opportunity inspected actual source");
    assert.ok(sources.length >= 14);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "user-notes.txt"), "utf8")), notes);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.test.mjs"), "utf8")), checks);
    assert.ok(!Object.values(result.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state)));
    assert.deepEqual(result.background, {});
    assert.deepEqual(store.replay(result.id), store.get(result.id));
    console.log(JSON.stringify({ contract: "worldspeaker-native-reconstruction", fixtureRoot: f.root, package: process.env.RINGS_TEST_PACKAGE ?? "source", calls, forms, nativeEditTakeoverDenied: deniedTakeover, idleOwnershipRecovered: ownershipRecovered, gmAcceptedWhileQuestionOpen: audits.length, pendingPlanInputClassified: true, controlledContinuationWake: true, retainedAudits: audits.length, currentReviews: 9, assignedWorkerWrites: writes.length, staleIntegrationRejected: freshnessRejected, behavioralChecks: { baseline: "fail", worker: "pass", freshGM: "pass" }, state: result.state, externalInferenceRequests: 0 }));
  }))); } catch (error) {
    console.error(JSON.stringify({ contract: "worldspeaker-native-failure", fixtureRoot: f.root, calls, phase, deniedTakeover, state: store.list()[0] }));
    throw error;
  } finally { store.close(); }
});
