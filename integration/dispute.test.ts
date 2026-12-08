import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Session } from "@opencode/schema/session";
import { parseTurn } from "./chain.js";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, roleModel, ownerAgent, response } from "./fixture.js";
import { Store } from "../src/store.js";

test("a concrete concern receives a direct response before a fresh native Wizard investigation", { timeout: 30000 }, async () => {
  let store!: Store; let requests = 0; let started = false; let wizardStep = 0; let answered = false; let experimentCall = 0; let observed: number | undefined; let wizardSessionAtExperiment: string | undefined;
  const done = Deferred.makeUnsafe<void>(); const reviews = new Set<string>();
  const f = await fixture(async (body, request) => {
    const index = ++requests; assert.ok(requests < 80, "Unexpected dispute loop");
    const w = store?.list()[0]; const call = (name: string, args: unknown) => response(index, { name, arguments: args });
    if (body.model === "ash-nazg" && !started) { started = true; return call("rings_start", { interpretation: "Investigate the concrete formula dispute", constraints: "Read only", acceptance: "Evidence resolves the disputed formula claim" }); }
    if (!w) return response(index);
    const concern = Object.values(w.concerns)[0];
    if (body.model === "ash-nazg" && concern && !answered) { answered = true; return call("rings_concern_response", { concern: concern.id, text: "The advocate believes subtraction of discount is equivalent. Investigate the numeric counterexample.", reopen: false }); }
    if (body.model === "rings-game-master") {
      if (!Object.keys(w.reviews).length) return call("rings_plan", { milestone: "plan", artifact: "formula-dispute-plan", question: "Determine whether the current formula implements a fractional discount before tax. Inspect invoice.mjs." });
      if (concern && !concern.responses.some(r => r.actor !== concern.author) && !Object.values(w.messages).some(m => m.kind === "discussion")) return call("rings_message", { to: "ash", text: `Respond directly to ${concern.id} before independent investigation.` });
      if (concern?.responses.some(r => r.actor !== concern.author) && !Object.keys(w.assignments).length) return call("rings_assign", { role: "wizard", objective: "Resolve the fractional-discount dispute against invoice.mjs and a concrete numeric example", boundaries: "Read and run the existing source. Do not edit.", acceptance: "Show the actual result and explain what evidence would change the recommendation", dependencies: [], writes: [], dispute: concern.id });
      const task = Object.values(w.assignments)[0];
      if (task?.state === "reported" && task.evidence.length === 0) throw new Error("Wizard failed to provide evidence");
      if (task?.state === "reported") return call("rings_accept_assignment", { assignment: task.id });
      if (task?.state === "accepted" && concern?.disposition === "unresolved") return call("rings_disposition", { concern: concern.id, disposition: "evidence", rationale: "The native experiment produced 119.9, not the required 108. The challenged equivalence is false. Recommend a formula repair; no repair was authorized in this investigation." });
      if (task?.state === "accepted" && concern?.disposition === "evidence") Effect.runSync(Deferred.succeed(done, undefined));
    }
    if (["rings-nenya", "rings-vilya", "rings-narya"].includes(body.model)) {
      const perspective = body.model.slice(6); const r = Object.values(w.reviews).find(r => r.perspective === perspective && !reviews.has(r.id));
      if (r) { reviews.add(r.id); return call("rings_review_result", { review: r.id, response: perspective === "vilya" ? "The claimed fractional-discount equivalence has a counterexample." : "No material concern in this read-only investigation.", ...(perspective === "vilya" ? { concern: { property: "correctness", claim: "Subtracting the fractional discount is not a percentage discount", evidence: [], resolution: "Evaluate 100 with discount 0.1 and tax 0.2", reopen: "An equivalent implemented formula is demonstrated" } } : {}) }); }
    }
    if (body.model === "rings-wizard") {
      const actor = Object.values(w.actors).find(a => a.role === "wizard")!;
      const task = w.assignments[actor.assignment!]!;
      if (wizardStep < 4) assert.equal(task.state, "running", "Wizard observations require an admitted running assignment");
      switch (++wizardStep) {
        case 1: return call("read", { path: "invoice.mjs" });
        case 2:
          assert.ok(concern, "Wizard investigation requires its concrete concern");
          assert.ok(concern.responses.some(r => r.actor !== concern.author), "A real other participant answered before investigation");
          wizardSessionAtExperiment = actor.sessionID; assert.ok(wizardSessionAtExperiment);
          assert.notEqual(wizardSessionAtExperiment, w.actors.gm!.sessionID);
          assert.notEqual(wizardSessionAtExperiment, w.actors[concern.author]!.sessionID);
          experimentCall = index;
          return call("shell", { command: `env -u NODE_TEST_CONTEXT ${JSON.stringify(process.execPath)} --input-type=module -e ${JSON.stringify('import {total} from "./invoice.mjs"; const actual = total(100,0.1,0.2); console.log("Observed=" + actual + "; expected=108; refutes=" + (actual !== 108));')}` });
        case 3: {
          const output = parseTurn(body, request).toolOutputs.find(o => o.call_id === `call_${experimentCall}_0`);
          assert.ok(output, "The fresh Wizard native experiment must return its own tool output");
          assert.match(output.output, /Observed=119\.9; expected=108; refutes=true/);
          observed = Number(output.output.match(/Observed=([^;]+);/)![1]); assert.equal(observed, 119.9); assert.notEqual(observed, 108);
          return call("rings_evidence", { artifact: "invoice.mjs", identity: "original-formula", method: "Fresh Wizard native Node evaluation of total(100,0.1,0.2)", result: "pass", behavior: `Observed ${observed}; this refutes the claimed equivalence to 108`, limits: "One counterexample refutes equivalence; no repair is implemented" });
        }
        case 4: return call("rings_result", { assignment: task.id, report: `Observed ${observed} rather than 108. Fractional discount must multiply the price. A changed source formula or changed discount contract would change the recommendation.`, evidence: Object.values(w.evidence).filter(e => e.reporter === actor.id && e.result === "pass").map(e => e.id) });
      }
    }
    return response(index);
  });
  const preserved = new Map(await Promise.all(["invoice.mjs", "invoice.test.mjs", "user-notes.txt"].map(async path => [path, await readFile(join(f.directory, path), "utf8")] as const)));
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Investigate the formula dispute. Do not change files." });
    yield* Deferred.await(done).pipe(Effect.timeout("15 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    for (const session of sessions) yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!;
    assert.equal(sessions.filter(s => s.agent === "ash-nazg").length, 1);
    const wizard = sessions.filter(s => s.agent === "rings-wizard"); assert.equal(wizard.length, 1);
    assert.equal(wizard[0]!.id, wizardSessionAtExperiment); assert.equal(wizard[0]!.parentID, w.actors.gm!.sessionID);
    assert.equal(Object.values(w.actors).filter(a => a.role === "wizard").length, 1);
    const events = store.events(w.id);
    const responseIndex = events.findIndex(e => Object.values((JSON.parse(e.body) as typeof w).concerns).some(c => c.responses.some(r => r.actor !== c.author)));
    const wizardIndex = events.findIndex(e => Object.values((JSON.parse(e.body) as typeof w).actors).some(a => a.role === "wizard"));
    assert.ok(responseIndex >= 0 && wizardIndex > responseIndex);
    assert.equal(Object.values(w.concerns)[0]!.disposition, "evidence");
    const proof = Object.values(w.evidence).find(e => e.reporter === Object.values(w.actors).find(a => a.role === "wizard")!.id)!;
    assert.equal(observed, 119.9); assert.ok(proof.sequence > events[wizardIndex]!.seq); assert.match(proof.behavior, /Observed 119\.9/);
    assert.equal(Object.values(w.assignments)[0]!.state, "accepted");
    assert.equal(Object.values(w.dispatches).filter(d => ["pending", "starting", "uncertain", "failed"].includes(d.state)).length, 0);
    for (const [path, original] of preserved) assert.equal(yield* Effect.promise(() => readFile(join(f.directory, path), "utf8")), original, `Read-only investigation preserves ${path}`);
    // File checks above yield to the native scheduler, which may commit later
    // bookkeeping. Compare replay with a current projection in one sync turn.
    const current = store.get(w.id)!;
    assert.deepEqual(store.replay(w.id), current);
    console.log(JSON.stringify({ contract: "native-wizard-dispute", root: root.id, directResponseEvent: responseIndex + 1, wizardEvent: wizardIndex + 1, observed, expected: 108, wizard: wizard[0]!.id }));
    yield* host.session.command({ sessionID: root.id, name: "rings-stop", text: "" });
  }))); } finally { store.close(); }
});
