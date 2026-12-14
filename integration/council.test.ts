import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Cause, Deferred, Effect, type Scope } from "effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, roleModel, ownerAgent, response, fixed } from "./fixture.js";
import { Plugin } from "@opencode/plugin/effect";
import { Store } from "../src/store.js";
import { parseTurn } from "./chain.js";
import type { Session } from "@opencode/schema/session";

const exportFixed = `export function exportRecords(records, format = "text") {
  if (format === "json") return JSON.stringify(records);
  if (format === "csv") {
    const quote = String.fromCharCode(34);
    const escape = value => {
      const text = String(value);
      return /[,\\r\\n"]/.test(text) ? quote + text.replaceAll(quote, quote + quote) + quote : text;
    };
    return ["name,amount", ...records.map(row => [row.name, row.amount].map(escape).join(","))].join("\\n");
  }
  if (format !== "text") throw new Error(\`Unknown format: \${format}\`);
  return records.map(({name,amount}) => \`\${name}: \${amount}\`).join("\\n");
}\n`;
const outboxFixed = "export async function flush(pending, send) { while (pending.length) { await send(pending[0]); pending.shift(); } }\n";
for (const scenario of [
  { name: "invoice", source: "invoice.mjs", check: "invoice.test.mjs", fixed, count: 4 },
  { name: "exports", source: "export.mjs", check: "export.test.mjs", fixed: exportFixed, count: 6 },
  { name: "outbox", source: "outbox.mjs", check: "outbox.test.mjs", fixed: outboxFixed, count: 5 },
  { name: "invoice", source: "invoice.mjs", check: "invoice.test.mjs", fixed, count: 4, unavailable: true },
] as const) {
const {source, check, fixed: corrected, count} = scenario;
const unavailable = "unavailable" in scenario;
const useOwner = scenario.name === "exports";
const artifact = `${scenario.name}-fixed-v1`;
const regressionCommand = `env -u NODE_TEST_CONTEXT ${JSON.stringify(process.execPath)} --test ${JSON.stringify(check)}`;
test(`council delivers ${scenario.name} with all Three ${unavailable ? "explicitly unavailable after native refusal" : "participating"}, direct GM dispatch, and one Ash-nazg`, { timeout: 45000 }, async () => {
  const done = Deferred.makeUnsafe<void, Error>(); let store!: Store; let requests = 0; let start = false; let workerStep = 0; let gmStep = 0; let answeredQuestion = false;
  let baselineCall = 0; let workerCheckCall = 0; let integratedCheckCall = 0;
  let baselineObserved = false; let repairedObserved = false; let integratedObserved = false;
  let acceptedBeforeIntegratedCheck = 0;
  const reviewed = new Set<string>(); const sent = new Set<string>();
  const nativeEvaluations: Array<Record<string, unknown>> = [];
  const nativeAttempts: Array<Record<string, unknown>> = [];
  const reviewerDenials = ["rings-nenya", "rings-vilya", "rings-narya"].map(resource => ({ action: "subagent", resource, effect: "deny" as const }));
  const observer = Plugin.define({ id: "council-unavailable-policy-observer", effect: ctx => Effect.gen(function* () {
    yield* ctx.permission.hook("evaluate", event => Effect.gen(function* () {
    if (event.action !== "subagent" || !event.resources.some(r => reviewerDenials.some(rule => rule.resource === r))) return;
    const caller = yield* ctx.session.get({ sessionID: event.sessionID }); assert.ok(caller.agent);
    const profile = yield* ctx.agent.get({ agentID: caller.agent });
    const root = yield* ctx.session.get({ sessionID: store.list()[0]!.root as typeof caller.id });
    nativeEvaluations.push({ workflow: store.list()[0]!.id, callerSession: caller.id, callerAgent: caller.agent, callerProfile: profile.data.permissions, callerSessionPermissions: caller.permissions ?? null, rootSessionCap: root.permissions, action: event.action, resources: event.resources, effectAfterRingsHook: event.effect });
    }).pipe(Effect.orDie));
    yield* ctx.tool.transform(editor => editor.update("subagent", native => {
      const execute = native.execute;
      native.execute = (input, context) => Effect.gen(function* () {
        if (!reviewerDenials.some(rule => rule.resource === input.agent)) return yield* execute(input, context);
        const caller = yield* ctx.session.get({ sessionID: context.sessionID }).pipe(Effect.orDie); assert.ok(caller.agent);
        const profile = yield* ctx.agent.get({ agentID: caller.agent }).pipe(Effect.orDie);
        const attempt: Record<string, unknown> = { workflow: store.list()[0]!.id, callerSession: caller.id, callerAgent: caller.agent, callerProfile: profile.data.permissions, callerSessionPermissions: caller.permissions ?? null, requestedAgentID: input.agent };
        nativeAttempts.push(attempt);
        return yield* execute(input, context).pipe(Effect.tapCause(cause => Effect.sync(() => { attempt.error = String(Cause.squash(cause)); })));
      });
    }));
  }) });
  const f = await fixture(async (body, request) => {
    const index = ++requests; assert.ok(requests < 100, "Unexpected message loop");
    const w = store?.list()[0]; const role = body.model;
    const call = (name: string, args: unknown) => response(index, { name, arguments: args });
    const turn = parseTurn(body, request);
    const nativeOutput = (callIndex: number) => {
      const output = turn.toolOutputs.find(o => o.call_id === `call_${callIndex}_0`);
      assert.ok(output, `Missing native tool output for call_${callIndex}_0 in ${role}`);
      return output.output;
    };
    const passingRegression = (output: string) => { assert.match(output, new RegExp(`pass ${count}\\b`)); assert.match(output, /fail 0\b/); };
    if (role === "ash-nazg") {
      if (!start) { start = true; return call("rings_start", { interpretation: `Repair ${source} against its behavioral regressions`, constraints: "Preserve user notes, regression tests and PROJECT.md. No commit.", acceptance: `${check} passes all ${count} cases` }); }
      if (w?.messages && Object.values(w.messages).some(m => m.to === "ash" && m.kind === "discussion") && !answeredQuestion) { answeredQuestion = true; return call("rings_message", { to: "gm", text: "Answer from the same Ash-nazg: preserve user-notes.txt." }); }
      if (w?.state === "closed") Effect.runSync(Deferred.succeed(done, undefined));
      return response(index, { text: "Waiting for the council or reporting its evidence." });
    }
    assert.ok(w, "Managed actor starts only after workflow registration");
    if (role === "rings-game-master") {
      if (!Object.keys(w.reviews).length) return call("rings_plan", { milestone: "plan", artifact: `${scenario.name}-plan-v1`, question: `Repair ${source} against ${check}. Preserve user notes and test contracts. Review this bounded change.` });
      if (!Object.keys(w.assignments).length) return call("rings_assign", { role: useOwner ? "owner" : "worker", objective: `Repair ${source} and run ${check}`, boundaries: `Only ${source}. Preserve user-notes.txt, PROJECT.md and regression tests.`, acceptance: `${check} passes all ${count} cases`, dependencies: [], writes: [source] });
      if (!sent.has("question")) { sent.add("question"); return call("rings_message", { to: "ash", text: "Confirm which user file must remain unchanged." }); }
      const task = Object.values(w.assignments).find(t => t.owner === "gm")!;
      if (task.state === "reported") return call("rings_accept_assignment", { assignment: task.id });
      if (task.state === "accepted" && !Object.values(w.reviews).some(r => r.milestone === "acceptance")) return call("rings_plan", { milestone: "acceptance", artifact, question: `Inspect the actual corrected ${source} and ${check}. Verify cohesion, value, and reasoning.` });
      if (task.state === "accepted" && gmStep === 0) { gmStep++; return call("read", { path: source }); }
      if (task.state === "accepted" && gmStep === 1) {
        // A new native behavioral check occurs AFTER accepting the owner/worker
        // outcome, not just a new timestamp on an earlier observation.
        acceptedBeforeIntegratedCheck = task.changedAtSequence!;
        assert.ok(Object.values(w.assignments).every(t => t.state === "accepted"));
        integratedCheckCall = index; gmStep++; return call("shell", { command: regressionCommand });
      }
      if (task.state === "accepted" && gmStep === 2) {
        passingRegression(nativeOutput(integratedCheckCall)); integratedObserved = true; gmStep++;
        return call("rings_evidence", { claims: [{ requirement: "objective", version: 1, candidate: artifact, purpose: "behavior" }], artifact: source, identity: artifact, method: `Fresh native shell after assignment acceptance: ${regressionCommand}`, result: "pass", behavior: `GM independently observed all ${count} ${scenario.name} behavioral regressions pass after accepting the integrated outcome`, limits: "Scripted actors; real native shell and scenario sources" });
      }
      if (Object.values(w.reviews).filter(r => r.milestone === "acceptance" && r.state === (unavailable ? "unavailable" : "answered")).length === 3 && task.state === "accepted" && integratedObserved && answeredQuestion && Object.values(w.evidence).some(e => e.reporter === "gm")) return call("rings_accept", { artifact, evidence: Object.values(w.evidence).filter(e => e.reporter === "gm").map(e => e.id), summary: `Fresh integrated ${scenario.name} regression is verified; all Three ${unavailable ? "were explicitly unavailable after native refusal, not agreement" : "responded"}.` });
      return response(index, { text: "Yield until a meaningful result arrives." });
    }
    if (["rings-nenya", "rings-vilya", "rings-narya"].includes(role)) {
      if (unavailable) {
        Effect.runSync(Deferred.fail(done, new Error(`Explicit root SESSION subagent denial failed: ${role} made a model request`)));
        return response(index, { text: "Unexpected reviewer admission recorded; fixture must fail." });
      }
      const actor = role.slice(6); const review = Object.values(w.reviews).find(r => r.perspective === actor && r.state === "pending" && !reviewed.has(r.id));
      if (review) { reviewed.add(review.id); return call("rings_review_result", { review: review.id, response: `${actor}: no material concern in the stated scope; this is a bounded ${scenario.name} repair.` }); }
      return response(index, { text: "Review submitted." });
    }
    if (role === "rings-owner") {
      const actor = Object.values(w.actors).find(a => a.role === "owner")!;
      const task = w.assignments[actor.assignment!]!;
      const child = Object.values(w.assignments).find(t => t.owner === actor.id);
      if (!child) return call("rings_assign", { role: "worker", objective: `Repair ${source} and run its regression`, boundaries: `Only ${source}. Preserve user notes and tests.`, acceptance: "The behavioral regression passes", dependencies: [], writes: [source] });
      if (child.state === "reported") return call("rings_accept_assignment", { assignment: child.id });
      if (child.state === "accepted" && task.state !== "reported" && task.state !== "accepted") return call("rings_result", { assignment: task.id, report: "Integrated the worker repair and inspected its exact native regression evidence.", evidence: child.evidence });
      return response(index);
    }
    if (role === "rings-worker") {
      const task = Object.values(w.assignments).find(t => w.actors[t.actor]?.role === "worker")!;
      switch (++workerStep) {
        case 1: return call("read", { path: source });
        case 2: baselineCall = index; return call("shell", { command: regressionCommand });
        case 3:
          assert.match(nativeOutput(baselineCall), /fail [1-9]\d*/); baselineObserved = true;
          return call("rings_evidence", { artifact: source, identity: `${scenario.name}-broken-v1`, method: regressionCommand, result: "fail", behavior: "The native scenario baseline exhibits the regression before repair", limits: "Preserved baseline failure, not selected as acceptance proof" });
        case 4: return call("write", { path: source, content: corrected });
        case 5: workerCheckCall = index; return call("shell", { command: regressionCommand });
        case 6:
          passingRegression(nativeOutput(workerCheckCall)); repairedObserved = true;
          return call("rings_evidence", { artifact: source, identity: artifact, method: regressionCommand, result: "pass", behavior: `All ${count} ${scenario.name} behavioral regressions pass against the corrected source`, limits: "One native scenario environment" });
        case 7: return call("rings_result", { assignment: task.id, report: `Repaired ${source}. The native baseline failed and the corrected regression passed.`, evidence: Object.values(w.evidence).filter(e => e.reporter === task.actor && e.result === "pass").map(e => e.id) });
      }
    }
    return response(index, { text: "Assignment report submitted." });
  }, { scenario: scenario.name, plugins: unavailable ? [observer] : [] });
  const preserved = new Map(await Promise.all([check, "PROJECT.md", "user-notes.txt"].map(async path => [path, await readFile(join(f.directory, path), "utf8")] as const)));
  store = new Store(join(f.root, "council.sqlite"));
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      // Agent PROFILE rules are role-local. The original failing probe put
      // these on Ash's profile, which legitimately does not cap GM delegation.
      // This explicit ROOT SESSION policy is the inherited delegation boundary.
      if (unavailable) yield* host.session.update({ sessionID: root.id, permissions: [{ action: "*", resource: "*", effect: "allow" }, ...reviewerDenials] });
      yield* host.session.prompt({ sessionID: root.id, text: `Repair ${source}. Preserve user-notes.txt, PROJECT.md and ${check}. Verify the behavioral regression. Do not commit.` });
      yield* Deferred.await(done).pipe(Effect.timeout("30 seconds"));
      const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
      for (const s of sessions) yield* host.session.wait({ sessionID: s.id }).pipe(Effect.timeout("5 seconds"));
      const w = store.list()[0]!;
      assert.equal(w.state, "closed"); assert.equal(w.root, root.id); assert.ok(answeredQuestion);
      assert.equal(sessions.filter(s => s.agent === "ash-nazg").length, 1);
      const gm = sessions.find(s => s.agent === "rings-game-master")!;
      assert.equal(gm.parentID, root.id);
      for (const role of ["rings-nenya", "rings-vilya", "rings-narya", "rings-worker"]) {
        if (unavailable && role !== "rings-worker") assert.equal(sessions.some(s => s.agent === role), false);
        else assert.equal(sessions.find(s => s.agent === role)?.parentID, role === "rings-worker" && useOwner ? sessions.find(s => s.agent === "rings-owner")!.id : gm.id);
      }
      assert.equal(Object.values(w.reviews).filter(r => r.state === (unavailable ? "unavailable" : "answered")).length, 6);
      assert.equal(yield* Effect.promise(() => readFile(join(f.directory, source), "utf8")), corrected);
      for (const [path, original] of preserved) assert.equal(yield* Effect.promise(() => readFile(join(f.directory, path), "utf8")), original, `Preserve ${path}`);
      assert.ok(baselineObserved && repairedObserved && integratedObserved);
      const selected = Object.values(w.evidence).filter(e => e.reporter === "gm");
      assert.equal(selected.length, 1); assert.ok(selected[0]!.sequence > acceptedBeforeIntegratedCheck); assert.equal(selected[0]!.retainedFrom, undefined);
      assert.ok(Object.values(w.assignments).every(t => t.state === "accepted" && selected[0]!.sequence > t.changedAtSequence!));
      assert.equal(Object.values(w.evidence).filter(e => e.result === "fail").length, 1);
      const baseline = Object.values(w.evidence).find(e => e.result === "fail")!;
      assert.ok(Object.values(w.assignments).every(t => !t.evidence.includes(baseline.id)));
      if (unavailable) {
        assert.ok(Object.values(w.reviews).every(r => r.notifiedAt === undefined && r.missingReason?.startsWith("notification-failed:") && r.response === undefined));
        const failed = Object.values(w.dispatches).filter(d => d.state === "failed"); assert.equal(failed.length, 6); assert.ok(failed.every(d => ["nenya", "vilya", "narya"].includes(d.actor)));
        const notice = JSON.parse(Object.values(w.messages).find(m => m.kind === "acceptance")!.text);
        assert.equal(notice.unavailableReviews.length, 6); assert.equal(notice.missingReviews.length, 0);
        assert.equal(nativeAttempts.length, 6); assert.ok(nativeAttempts.every(e => e.callerAgent === "rings-game-master" && /Subagent denied: rings-/.test(String(e.error)) && e.workflow === w.id));
        // Installed native configured hard-denies short-circuit before the
        // permission.evaluate hook. A missing hook event is not missing admission.
        assert.ok(nativeEvaluations.every(e => e.effectAfterRingsHook === "deny"));
        console.log(JSON.stringify({ contract: "explicit-root-session-reviewer-denial", workflow: w.id, root: root.id, attempts: nativeAttempts, evaluations: nativeEvaluations }));
      } else assert.ok(Object.values(w.reviews).every(r => r.notifiedAt !== undefined || r.state === "answered"));
      assert.equal(Object.values(w.dispatches).filter(d => ["pending", "starting", "uncertain"].includes(d.state)).length, 0);
      assert.deepEqual(store.replay(w.id), store.get(w.id));
      console.log(JSON.stringify({ contract: "council-integrated-edit", scenario: scenario.name, unavailableNotifications: unavailable, root: root.id, gameMaster: gm.id, actors: sessions.length, reviews: reviewed.size, nativeRegression: { baseline: "fail", repaired: "pass", integratedAfterAssignmentAcceptance: "pass", cases: count }, requests, events: store.get(w.id)!.sequence }));
    })));
  } catch (error) {
    const w = store.list()[0];
    console.error(JSON.stringify({ contract: "council-fixture-failure", scenario: scenario.name, unavailableNotifications: unavailable, fixtureRoot: f.root, state: w?.state, dispatches: w?.dispatches, reviews: w?.reviews }));
    throw error;
  } finally { store.close(); }
});
}
