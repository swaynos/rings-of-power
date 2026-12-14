import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import { Plugin } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Session } from "@opencode/schema/session";
import { Store } from "../src/store.js";
import { envelopeContentHash } from "../src/schema.js";
import { fixture, ownerAgent, response, roleModel } from "./fixture.js";

const correction = "Change the requirement: verify alpha.json only. Do not verify beta.json or a combined sum. Report the independently checked alpha sum. Preserve the read-only constraints.";
const identity = "alpha-only-observed-v2";
const sha = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

test("native correction revokes a reported old worker, retains its cancelled notice, and closes alpha-only with current reviews and fresh evidence", { timeout: 30000 }, async () => {
  let store!: Store; let directory = ""; let requests = 0; let started = false;
  let corrected = false; let freshRead = false; let acceptSent = false; let acceptError = "";
  let waitNative: (sid: string) => Promise<void> = async () => { throw new Error("Host not ready"); };
  const oldReady = Deferred.makeUnsafe<void>();
  const workerStage = new Map<string, number>();
  const reads: Array<{ session: string; path: string; revision: number; sequence: number }> = [];
  const modelRequests: Array<{ session: string; afterCorrection: boolean }> = [];
  const probe = Plugin.define({ id: "test-correction-native-observations", effect: ctx => Effect.gen(function* () {
    yield* ctx.session.hook("model.request", event => Effect.sync(() => {
      if (event.kind === "primary") modelRequests.push({ session: event.sessionID, afterCorrection: corrected });
    }));
    yield* ctx.tool.hook("execute.after", event => Effect.sync(() => {
      const w = store?.list()[0];
      if (event.tool === "read" && event.status === "completed" && w) reads.push({
        session: event.sessionID, path: (event.input as { path: string }).path,
        revision: w.objectives.at(-1)!.revision, sequence: w.sequence,
      });
      if (event.tool === "execute" && (event.input as { code?: string }).code?.includes("tools.rings.accept(")) {
        const result = JSON.stringify(event.status === "error" ? event.error : event.result);
        if (/Pending outbound delivery targets a cancellation obligation/.test(result)) acceptError = result;
      }
    }));
  }) });
  const f = await fixture(async body => {
    const index = ++requests; const w = store?.list()[0]; const revision = w?.objectives.at(-1)!.revision;
    if (body.model === "ash-nazg" && !started) {
      started = true;
      return response(index, { name: "rings_start", arguments: {
        interpretation: "Verify alpha.json, beta.json and the combined sum",
        constraints: "Read-only: no edits, shell, commits or external services",
        acceptance: "Independent artifact observations and current Rings evidence",
      } });
    }
    if (!w) return response(index);
    const currentReviews = Object.values(w.reviews).filter(r => r.revision === revision);
    if (body.model === "rings-game-master" && w.state === "active") {
      if (!currentReviews.some(r => r.milestone === "plan")) return response(index, { name: "rings_plan", arguments: {
        milestone: "plan", artifact: `native-correction-plan-v${revision}`,
        question: revision === 1 ? "Read both files and verify each expectedSum and the combined sum" : correction,
      } });
      if (currentReviews.some(r => r.milestone === "plan" && r.state !== "answered")) return response(index);
      const task = Object.values(w.assignments).find(a => a.revision === revision && a.state !== "stale");
      if (!task) return response(index, { name: "rings_assign", arguments: {
        role: "worker", objective: revision === 1 ? "Read alpha.json and beta.json and independently verify their sums" : "Read alpha.json ONLY and independently verify 4 + 7 + 9 = 20 against expectedSum",
        boundaries: "Native reads and typed evidence/result only; no writes, shell, commits or external services",
        acceptance: revision === 1 ? "Report the observed original scope" : "Report alpha contents and sum 20; do not read beta or claim combined verification",
        dependencies: [], writes: [],
      } });
      if (revision === 1 && task.state === "reported") {
        await Effect.runPromise(Deferred.succeed(oldReady, undefined));
        return response(index, { text: "Yielding before accepting the reported original worker." });
      }
      if (revision !== 2) return response(index);
      if (task.state === "reported") {
        // Join the actual reporter, not a guessed delay or a fabricated idle
        // timestamp. accept_assignment still performs all its native fences.
        await waitNative(w.actors[task.actor]!.sessionID!);
        await Effect.runPromise(Effect.gen(function* () {
          while (Object.values(store.get(w.id)!.background).some(b => b.sessionID === w.actors[task.actor]!.sessionID)) yield* Effect.sleep("5 millis");
        }).pipe(Effect.timeout("3 seconds")));
        return response(index, { name: "rings_accept_assignment", arguments: { assignment: task.id } });
      }
      if (task.state !== "accepted") return response(index);
      if (!freshRead) {
        freshRead = true;
        return response(index, { name: "read", arguments: { path: join(directory, "alpha.json") } });
      }
      const integrated = Object.values(w.evidence).find(e => e.reporter === "gm" && e.revision === 2 && e.identity === identity);
      if (!integrated) return response(index, { name: "rings_evidence", arguments: {
        claims: [{ requirement: "objective", version: 2, candidate: identity, purpose: "behavior" }], artifact: "alpha.json", identity, method: "Fresh successful native read AFTER component acceptance; independently calculate 4 + 7 + 9",
        result: "pass", behavior: "Observed values [4,7,9], expectedSum 20; independent sum 20 matches. No beta/combined verification.",
        limits: "Scripted local provider fixture; only the observed alpha content",
      } });
      if (!currentReviews.some(r => r.milestone === "acceptance")) return response(index, { name: "rings_plan", arguments: {
        milestone: "acceptance", artifact: identity, question: "Current alpha-only observation: values [4,7,9], expectedSum 20, independently checked sum 20. No beta or combined claim.",
      } });
      if (!acceptSent && currentReviews.every(r => r.state === "answered")) {
        acceptSent = true;
        return response(index, { name: "rings_accept", arguments: {
          artifact: identity, evidence: [integrated.id],
          summary: "Alpha independently sums to 20 and matches expectedSum. Corrected scope only; all current reviews answered and component accepted.",
        } });
      }
      return response(index);
    }
    if (body.model === "rings-worker") {
      const task = Object.values(w.assignments).find(a => a.revision === revision && ["running", "reported"].includes(a.state));
      assert.ok(task, "no stale worker should reach the provider after correction");
      const stage = workerStage.get(task.id) ?? 0; workerStage.set(task.id, stage + 1);
      if (stage === 0) return response(index, { name: "read", arguments: { path: join(directory, "alpha.json") } });
      if (revision === 1 && stage === 1) return response(index, { name: "read", arguments: { path: join(directory, "beta.json") } });
      const proof = Object.values(w.evidence).find(e => e.reporter === task.actor && e.revision === revision);
      if (!proof) return response(index, { name: "rings_evidence", arguments: {
        artifact: revision === 1 ? "alpha.json + beta.json" : "alpha.json",
        identity: revision === 1 ? "both-files-observed-v1" : "alpha-component-v2",
        method: "Successful native file reads and independent in-runtime arithmetic",
        result: "pass", behavior: revision === 1 ? "Alpha sums to 20; beta sums to 4; combined 24." : "Only alpha read: values [4,7,9], expectedSum 20, independent sum 20.",
        limits: "Only the assigned revision and observed files",
      } });
      if (task.state === "running") return response(index, { name: "rings_result", arguments: {
        assignment: task.id, report: revision === 1 ? "Original scope reported; not accepted." : "Alpha independently sums to 20 and matches expectedSum. No beta/combined verification.",
        evidence: [proof.id],
      } });
      return response(index);
    }
    const perspective = body.model?.replace("rings-", "");
    const review = currentReviews.find(r => r.perspective === perspective && r.state === "pending");
    if (review) return response(index, { name: "rings_review_result", arguments: {
      review: review.id, response: revision === 1 ? "Original bounded read-only plan inspected; no material concern." : "Current alpha-only scope and evidence inspected; no beta or combined claim; no material concern.",
    } });
    return response(index);
  }, { plugins: [probe] });
  directory = f.directory;
  await writeFile(join(directory, "alpha.json"), JSON.stringify({ values: [4, 7, 9], expectedSum: 20 }));
  await writeFile(join(directory, "beta.json"), JSON.stringify({ values: [3, 0, 1], expectedSum: 4 }));
  const protectedFiles = ["alpha.json", "beta.json", "invoice.mjs", "invoice.test.mjs", "user-notes.txt"];
  const beforeFiles = Object.fromEntries(await Promise.all(protectedFiles.map(async name => [name, sha(await readFile(join(directory, name)))])));
  store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    waitNative = sid => Effect.runPromise(host.session.wait({ sessionID: Session.ID.make(sid) }).pipe(Effect.timeout("5 seconds")));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Read alpha.json and beta.json; verify both expected sums and their combined sum. Read-only; use Rings." });
    yield* Deferred.await(oldReady).pipe(Effect.timeout("8 seconds"));
    const original = store.list()[0]!; const gm = Session.ID.make(original.actors.gm!.sessionID!);
    const oldTask = Object.values(original.assignments).find(a => a.revision === 1)!;
    const oldSession = Session.ID.make(original.actors[oldTask.actor]!.sessionID!);
    yield* host.session.wait({ sessionID: oldSession }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: gm }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const before = store.get(original.id)!;
    assert.equal(before.assignments[oldTask.id]!.state, "reported");
    assert.ok(Object.values(before.dispatches).filter(d => d.actor === oldTask.actor).every(d => d.state === "started"));
    assert.equal(Object.values(before.reviews).filter(r => r.revision === 1 && r.state === "answered").length, 3);
    const oldHistory = JSON.stringify(yield* host.session.context({ sessionID: oldSession }));
    const persistent = Object.fromEntries(["gm", "nenya", "vilya", "narya"].map(id => [id, before.actors[id]!.sessionID]));
    const oldEvidence = Object.fromEntries(Object.entries(before.evidence).filter(([, e]) => e.revision === 1));
    corrected = true;
    yield* host.session.command({ sessionID: root.id, name: "rings-correct", text: correction });
    yield* Effect.gen(function* () {
      while (store.get(original.id)!.state !== "closed" && !acceptError) yield* Effect.sleep("10 millis");
    }).pipe(Effect.timeout("10 seconds"));
    let settled = store.get(original.id)!;
    assert.equal(settled.state, "closed", JSON.stringify({
      reason: "Current correction notice to a permanently stale worker must not block native closure", acceptError,
      pending: Object.values(settled.messages).filter(m => ["pending", "sending"].includes(m.state)),
    }));
    // Native interrupt acknowledgement is insufficient; positively join every
    // actual actor and let durable post-close cancellation recovery finish.
    for (const actor of Object.values(settled.actors)) if (actor.sessionID) yield* host.session.wait({ sessionID: Session.ID.make(actor.sessionID) }).pipe(Effect.timeout("5 seconds"));
    yield* Effect.gen(function* () {
      while (Object.values(store.get(original.id)!.cancellations).some(s => s !== "confirmed") || Object.keys(store.get(original.id)!.background).length) yield* Effect.sleep("20 millis");
    }).pipe(Effect.timeout("5 seconds"));
    settled = store.get(original.id)!;
    const obsolete = Object.values(settled.messages).find(m => m.kind === "human-correction" && m.from === "ash" && m.to === oldTask.actor && m.revision === 2)!;
    assert.ok(obsolete, "retain the exact correction envelope rather than silently suppressing history");
    assert.equal(obsolete.state, "cancelled"); assert.ok(obsolete.error, "terminal notice needs an explicit audited reason");
    assert.ok(obsolete.text.includes(correction)); assert.equal(obsolete.contentHash, envelopeContentHash(obsolete));
    assert.equal(settled.assignments[oldTask.id]!.state, "stale"); assert.equal(settled.cancellations[oldSession], "confirmed");
    assert.equal(modelRequests.filter(r => r.session === oldSession && r.afterCorrection).length, 0);
    assert.equal(JSON.stringify(yield* host.session.context({ sessionID: oldSession })), oldHistory);
    for (const [id, sid] of Object.entries(persistent)) assert.equal(settled.actors[id]!.sessionID, sid);
    for (const [id, e] of Object.entries(oldEvidence)) assert.deepEqual(settled.evidence[id], e);
    const current = Object.values(settled.assignments).find(a => a.revision === 2)!;
    assert.equal(current.state, "accepted");
    const workerReads = reads.filter(r => r.session === settled.actors[current.actor]!.sessionID);
    assert.deepEqual(workerReads.map(r => r.path), [join(directory, "alpha.json")]);
    const integrated = Object.values(settled.evidence).find(e => e.reporter === "gm" && e.identity === identity)!;
    assert.ok(integrated.sequence > current.changedAtSequence!);
    assert.ok(reads.some(r => r.session === gm && r.revision === 2 && r.path === join(directory, "alpha.json") && r.sequence >= current.changedAtSequence! && r.sequence < integrated.sequence));
    assert.equal(Object.values(settled.reviews).filter(r => r.revision === 2 && r.state === "answered").length, 6);
    assert.ok(!Object.values(settled.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state)));
    assert.ok(!Object.values(settled.messages).some(m => ["pending", "sending"].includes(m.state)));
    assert.deepEqual(settled.background, {}); assert.equal(settled.acceptedArtifact, identity);
    assert.equal(settled.objectives.at(-1)!.text, correction);
    const synced = store.get(original.id)!;
    assert.deepEqual(store.replay(original.id), synced, "synchronous replay/current comparison, not absolute sequence assumptions");
    console.log(JSON.stringify({ contract: "native-correction-terminal-notice-closure", requests, obsoleteNotice: obsolete.id, noticeState: obsolete.state, currentArtifact: identity, currentReviews: 6 }));
  }))); } finally {
    const proof = join(process.cwd(), ".artifacts/final-paid-repairs/correction-delivery/native-fixtures");
    await mkdir(proof, { recursive: true });
    const target = await mkdtemp(join(proof, "case-"));
    await writeFile(join(f.root, "workflow-observed.json"), JSON.stringify(store.list()[0] ?? null, null, 2));
    store.close();
    await cp(f.root, target, { recursive: true });
    console.log(JSON.stringify({ contract: "native-correction-fixture", artifacts: target, module: import.meta.url }));
  }
  for (const name of protectedFiles) assert.equal(sha(await readFile(join(directory, name))), beforeFiles[name], `${name} must remain byte-identical`);
});
