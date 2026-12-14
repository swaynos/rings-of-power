/** Private trial measurement isolation only. Never shipped in dist/src. */
import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { Plugin, Tool } from "@opencode/plugin/effect";
import type { Workflow } from "../src/schema.js";

/** This private fixture reserves every no-write worker for a reader measurement.
 * Native role/permission checks still run; non-reader investigations use Wizards. */
export function blindReader(w: Workflow, sessionID: string) {
  const actor = Object.values(w.actors).find(a => a.sessionID === sessionID);
  const task = actor?.assignment && w.assignments[actor.assignment];
  if (!actor || actor.role !== "worker" || !task || task.writes.length) return;
  return { actor, task };
}
const textOf = (part: unknown): string => typeof part === "object" && part !== null && "text" in part && typeof part.text === "string" ? part.text : "";
export function isolateReaderSystem<T>(w: Workflow, sessionID: string, system: T[]) {
  const reader = blindReader(w, sessionID); if (!reader) return;
  const question = [reader.task.objective, reader.task.boundaries, reader.task.acceptance].join("\n");
  if (!question.includes("blind.txt") || !question.includes("questions.json"))
    throw new Error("Private fixture no-write workers are reader measurements and require both named sources. Use an authorized Wizard for non-reader investigation; no native authority is changed.");
  if (/\b(?:raw-[ab]|beacon-a|render-a|bid-x|creative-k)\b|\b2\s+raw\b|\b1\s+unique\b|\braw(?:Beacons)?\s*[=:]\s*2|\bunique(?:Beacons)?\s*[=:]\s*1/i.test(question))
    throw new Error("Private blinded assignment contains fixture answer identifiers or expected counts. GM must rework a question-only commission; this is not evidence of reader comprehension.");
  const removed = system.filter(p => textOf(p).startsWith("Current Rings workflow:"));
  if (removed.length !== 1) throw new Error("Private blinded-reader measurement requires exactly one known shared Rings context segment; fail closed rather than expose an unrecognized digest");
  const kept = system.filter(p => !removed.includes(p));
  if (kept.some(p => /Authoritative Rings digest|Current objective:/.test(textOf(p)))) throw new Error("Private blinded reader would receive shared objective/answer context");
  if (!kept.some(p => textOf(p).startsWith("Authoritative actor authority:"))) throw new Error("Do not remove the native Rings authority boundary for a measurement");
  system.splice(0, system.length, ...kept);
  return { assignment: reader.task.id, actor: reader.actor.id, withheldSharedDigest: true, nativeAuthorityPreserved: true,
    removedSHA256: createHash("sha256").update(removed.map(textOf).join("\n")).digest("hex") };
}
export function blindReaderIsolation(statePath: string, runtime: string) {
  return Plugin.define({ id: "private-trial-blind-reader-isolation", effect: ctx => Effect.gen(function* () {
    const directory = join(runtime, "blind-context");
    const current = (sessionID: string) => {
      const db = new DatabaseSync(statePath, { readOnly: true });
      try {
        const row = db.prepare("SELECT w.body FROM session_index i JOIN workflows w ON w.id=i.workflow WHERE i.sessionID=?").get(sessionID) as { body: string } | undefined;
        return row ? JSON.parse(row.body) as Workflow : undefined;
      } finally { db.close(); }
    };
    const receipts = (w: Workflow) => {
      let names: string[];
      try { names = readdirSync(directory).filter(n => n.endsWith(".json")); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
      if (names.length > 4096) throw new Error("Private receipt inventory exceeded its bound");
      return names.map(n => JSON.parse(readFileSync(join(directory, n), "utf8")) as { assignment: string; sessionID: string; receiptID: string; withheldSharedDigest: boolean; nativeAuthorityPreserved: boolean; createdAt: number; removedSHA256: string })
        .filter(r => w.assignments[r.assignment] && w.actors[w.assignments[r.assignment]!.actor]?.sessionID === r.sessionID);
    };
    yield* ctx.tool.transform(editor => {
      const status = editor.get("rings_status");
      if (!status) throw new Error("Private receipts require the already registered native Rings tools");
      editor.add({ name: "trial_blind_receipts", description: "Private measurement only: read native reader-isolation process receipts. No file access, answer content, product success or authority is granted. Call with {} while your native turn permits it.", input: status.input, options: { namespace: "rings", codemode: true, pinned: true },
        execute: (_, c) => Effect.sync(() => {
          const w = current(c.sessionID); if (!w) throw new Error("No private workflow");
          const actor = Object.values(w.actors).find(a => a.sessionID === c.sessionID);
          if (!actor || !["game-master", "ash-nazg"].includes(actor.role)) throw new Error("Only the existing private coordinator may inspect process receipts");
          const all = receipts(w), groups = [...new Set(all.map(r => r.assignment))].map(assignment => {
            const own = all.filter(r => r.assignment === assignment);
            return { assignment, sessionID: own[0]!.sessionID, contexts: own.length,
              withheldSharedDigest: own.every(r => r.withheldSharedDigest), nativeAuthorityPreserved: own.every(r => r.nativeAuthorityPreserved),
              receiptIDs: own.slice(-64).map(r => r.receiptID), omittedReceiptIDs: Math.max(0, own.length - 64),
              proofSHA256: createHash("sha256").update(JSON.stringify(own)).digest("hex") };
          });
          return { content: JSON.stringify({ scope: "private-process-receipts", readers: groups,
            limits: "Process isolation metadata only, not reader correctness or product acceptance. Native role/lifecycle/permission guards remain. Do not read runtime directories or invent another executor." }) };
        }).pipe(Effect.orDie) });
      editor.update("rings_result", tool => {
        const original = tool.execute;
        tool.execute = (input, c) => original(input, c).pipe(Effect.map(result => {
          const w = current(c.sessionID), reader = w && blindReader(w, c.sessionID);
          if (!w || !reader) return result;
          return { content: JSON.stringify({ workflow: w.id, assignment: reader.task.id, state: reader.task.state,
            reportRecorded: ["reported", "accepted"].includes(reader.task.state),
            limits: "Own report acknowledgement only. The original native executor and durable result are unchanged. Shared goal, recovery, decision and other-answer details are withheld from this private blinded reader; no acceptance or new authority is granted." }) };
        }));
      });
    });
    yield* ctx.session.hook("context", event => Effect.sync(() => {
      const w = current(event.sessionID); if (!w || !blindReader(w, event.sessionID)) return;
      const receipt = isolateReaderSystem(w, event.sessionID, event.system)!;
      for (const name of Object.keys(event.tools)) if (!["read", "execute", "rings_evidence", "rings_result"].includes(name)) delete event.tools[name];
      const proof = { ...receipt, receiptID: "trial-isolation-" + randomUUID(), sessionID: event.sessionID, tools: Object.keys(event.tools), createdAt: Date.now(),
        resultResponsesSanitized: true,
        limits: "Trial-only shared-answer isolation. Original native authority, lifecycle and permissions remain, as does the reader's own neutral assignment. Process metadata is not product evidence, answer scoring or permission." };
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, event.sessionID + "-" + proof.receiptID + ".json"), JSON.stringify(proof, null, 2), { mode: 0o600 });
      event.system.push({ type: "text", text: "Private blinded-reader process receipt (trial-only): " + JSON.stringify(proof) + "\nThis receipt concerns withholding shared task answers, objectives, recoveries and decisions. Native authority/role instructions are retained safeguards, not answer sources. Report any actual contrary exposure; this receipt does not establish answer correctness or product success." });
    }).pipe(Effect.orDie));
    yield* ctx.tool.hook("execute.before", event => Effect.try({ try: () => {
      const w = current(event.sessionID); if (!w || !blindReader(w, event.sessionID)) return;
      if (!["read", "execute", "rings_evidence", "rings_result", "rings.evidence", "rings.result"].includes(event.tool))
        throw new Error("Private blinded reader may use only the two named capture/question sources and its own evidence/result tools; shared status, other answers and source/oracle tools are withheld");
      if (event.tool === "read") {
        const input = event.input as { path?: unknown };
        if (typeof input.path !== "string" || ![resolve(w.directory, "blind.txt"), resolve(w.directory, "questions.json")].includes(resolve(w.directory, input.path)))
          throw new Error("Private blinded reader may read only blind.txt and questions.json");
      }
    }, catch: error => new Tool.Error({ message: error instanceof Error ? error.message : String(error) }) }));
  }) });
}
