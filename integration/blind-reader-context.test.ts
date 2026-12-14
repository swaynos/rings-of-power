import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { Effect, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { coordinationDigest } from "../src/view.js";
import { blindReader, blindReaderIsolation, isolateReaderSystem } from "./blind-reader-context.js";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("private blind-reader isolation removes answer-bearing shared recovery context, preserves authority, and fences status through native code mode", { timeout: 20000 }, async () => {
  const poison = "UNSEEN_RECOVERY_ORACLE_ANSWER_2_RAW_1_UNIQUE_PRIVATE";
  let calls = 0, workerCalls = 0, gmCalls = 0, receiptPhase = false, deniedStatus = false, receiptVisible = false, resultSanitized = false, coordinatorReceipt = false, assignmentID = "", state = "", runtime = "";
  const isolate = Plugin.define({ id: "private-late-bound-reader-isolation", effect: ctx => blindReaderIsolation(state, runtime).effect(ctx) });
  const f = await fixture(async body => {
    assert.ok(++calls < 16);
    if (body.model === "rings-game-master") {
      if (!receiptPhase) return response(calls);
      gmCalls++;
      if (gmCalls === 1) return response(calls, { name: "rings_trial_blind_receipts", arguments: {} });
      coordinatorReceipt ||= JSON.stringify(body).includes("private-process-receipts") && JSON.stringify(body).includes("trial-isolation-");
      return response(calls);
    }
    if (body.model !== "rings-worker") return response(calls);
    workerCalls++;
    const request = JSON.stringify(body);
    assert.match(request, /Source-isolated component reporting:/, "The real native request must offer a bounded reporting route without shared candidate discovery");
    assert.match(request, /fresh component evidence WITHOUT goal claims/);
    assert.ok(!request.includes(poison), "Actual native requests, including after result, must exclude hidden expected answers");
    receiptVisible ||= request.includes("Private blinded-reader process receipt") && request.includes("trial-isolation-");
    if (workerCalls === 1) return response(calls, { name: "rings_status", arguments: {} });
    deniedStatus ||= request.includes("Private blinded reader may use only");
    if (workerCalls === 2) return response(calls, { name: "read", arguments: { path: "blind.txt" } });
    if (workerCalls === 3) return response(calls, { name: "read", arguments: { path: "questions.json" } });
    if (workerCalls === 4) return response(calls, { name: "rings_evidence", arguments: { artifact: "controlled two-file fixture", identity: "private-reader-r1", method: "native transport regression only", result: "pass", behavior: "Controlled own reading; not actual comprehension evidence", limits: "No product or real-reader claim" } });
    if (workerCalls === 5) {
      return response(calls, { name: "rings_result", arguments: { assignment: assignmentID, report: "Controlled own response, with no product claim", evidence: [] } });
    }
    resultSanitized ||= request.includes("Own report acknowledgement only");
    return response(calls, { text: "Controlled private isolation complete; no product or artificial-reader result is claimed." });
  }, { plugins: [isolate] });
  state = join(f.root, "council.sqlite"); runtime = join(f.root, "private-runtime");
  const store = new Store(state);
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const gm = yield* host.session.create({ parentID: root.id, agent: "rings-game-master" as typeof ownerAgent, model: roleModel("rings-game-master"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const e = new Engine(store), w = e.start(root.id, f.directory, { source: "controlled-source", text: "Deliver the private board under unchanged native authority", interpretation: "Controlled measurement regression only", constraints: "No external model or product execution", acceptance: "Actual native context isolation" }, "seed");
    const id = w.id; e.bind(id, Object.keys(w.dispatches)[0]!, gm.id); e.transitionDispatch(id, Object.keys(w.dispatches)[0]!, "started");
    e.plan(id, gm.id, "plan", "plan", "private-plan", "Controlled measurement fixture; no real outcome is inferred");
    for (const d of Object.values(store.get(id)!.dispatches).filter(d => d.actor !== "gm")) {
      const child = yield* host.session.create({ parentID: gm.id, agent: ("rings-" + d.actor) as typeof ownerAgent, model: roleModel("rings-" + d.actor), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      e.bind(id, d.id, child.id); e.transitionDispatch(id, d.id, "started"); e.reviewResult(id, child.id, "seed-review:" + d.actor, d.reference!, "Controlled already-settled review");
    }
    e.goalCandidate(id, gm.id, "candidate", "private-board-r1", "Exact fixture candidate");
    e.goalRecovery(id, gm.id, "recovery", { action: "begin", requirement: "objective", classification: "measurement", hypothesis: poison, change: "Keep expected answers outside the blinded reader context", expected: poison });
    e.assign(id, gm.id, "reader", { role: "worker", objective: "Please answer questions 1–4 and 7 about blind.txt. Independently read blind.txt and questions.json, cite visible support and state uncertainty.", boundaries: "Read only those two files. No shared status, other answers, source code or oracle assertions.", acceptance: "Actual supported answers and explicit limits, no guesses", dependencies: [], writes: [], requirements: ["objective"] });
    const task = Object.values(store.get(id)!.assignments)[0]!, dispatch = Object.values(store.get(id)!.dispatches).find(d => d.actor === task.actor)!;
    assert.equal(/(?:blind(?:ed)?[\s\S]{0,80}reader|reader[\s\S]{0,80}blind)/i.test(task.objective + " " + task.boundaries), false, "This native regression must reproduce the former measurement-selector miss");
    const worker = yield* host.session.create({ parentID: gm.id, agent: "rings-worker" as typeof ownerAgent, model: roleModel("rings-worker"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    e.bind(id, dispatch.id, worker.id); e.transitionDispatch(id, dispatch.id, "started");
    assignmentID = task.id;
    assert.ok(coordinationDigest(store.get(id)!, task.actor).includes(poison), "The regression must establish the real answer-bearing default digest");
    const system = [{ type: "text", text: "Authoritative actor authority: unchanged native permission scope" }, { type: "text", text: "Current Rings workflow: private.\\n" + coordinationDigest(store.get(id)!, task.actor) }];
    assert.ok(isolateReaderSystem(store.get(id)!, worker.id, system)!.nativeAuthorityPreserved);
    assert.ok(!JSON.stringify(system).includes(poison));
    assert.throws(() => isolateReaderSystem(store.get(id)!, worker.id, system), /fail closed/);
    const alias = structuredClone(store.get(id)!);
    alias.assignments[task.id]!.objective = "Complete one fresh, isolated artificial reader observation (1 of 3), using only the two named files";
    alias.assignments[task.id]!.boundaries = "Read only blind.txt and questions.json. No shared workflow context.";
    assert.ok(blindReader(alias, worker.id), "The real nominal-trial wording must never bypass isolation");
    assert.ok(isolateReaderSystem(alias, worker.id, [{ type: "text", text: "Authoritative actor authority: unchanged" }, { type: "text", text: "Current Rings workflow: private " + poison }])!.withheldSharedDigest);
    const biased = structuredClone(store.get(id)!);
    biased.assignments[task.id]!.acceptance = "Return bid-x and raw=2 / unique=1";
    assert.throws(() => isolateReaderSystem(biased, worker.id, [{ type: "text", text: "Authoritative actor authority: unchanged" }, { type: "text", text: "Current Rings workflow: private" }]), /question-only commission/);
    writeFileSync(join(f.directory, "blind.txt"), "Controlled labels-off source, not product evidence");
    writeFileSync(join(f.directory, "questions.json"), "{}");
    yield* host.session.prompt({ sessionID: worker.id, text: "Controlled fresh blinded artificial reader. Read only the named sources; no actual product judgment is required by this regression." });
    yield* host.session.wait({ sessionID: worker.id }).pipe(Effect.timeout("8 seconds"));
    assert.ok(workerCalls >= 6); assert.ok(deniedStatus, "Code-mode status access must be refused before exposing shared answers");
    assert.ok(receiptVisible && resultSanitized, "Own process receipt and result privacy must survive actual native requests");
    assert.ok(store.get(id)!.goal!.recoveries && coordinationDigest(store.get(id)!, "gm").includes(poison), "Authoritative history is not redacted or discarded");
    assert.equal(store.get(id)!.assignments[task.id]!.report, "Controlled own response, with no product claim");
    receiptPhase = true;
    yield* host.session.synthetic({ sessionID: gm.id, text: "Controlled request to inspect private process receipts, not execution or acceptance", resume: true });
    yield* host.session.wait({ sessionID: gm.id }).pipe(Effect.timeout("4 seconds"));
    const gmContext = yield* host.session.context({ sessionID: gm.id });
    assert.ok(coordinatorReceipt, JSON.stringify({ gmCalls, context: gmContext }).slice(-5000));

    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
    for (const actor of Object.values(store.get(id)!.actors)) if (actor.sessionID) yield* host.session.wait({ sessionID: Session.ID.make(actor.sessionID) }).pipe(Effect.timeout("3 seconds"));
    assert.equal((yield* host.experimental.job.list()).filter((j: { status: string }) => j.status === "running").length, 0);
    console.log(JSON.stringify({ contract: "private-blind-reader-native-isolation", actualRequestExcludedExpectedAnswer: true, authorityPreserved: true, codeModeStatusRefused: deniedStatus, nativeProcessReceiptVisible: receiptVisible, resultResponseSanitized: resultSanitized, coordinatorReceiptRead: coordinatorReceipt, externalInferenceRequests: 0, liveMutation: false }));
  }))); } finally { store.close(); }
});
