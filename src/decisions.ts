import { assertRepairAdmission, requirementReady } from "./goals.js";
import { createHash } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, posix, relative, resolve } from "node:path";
import type { Assignment, Workflow } from "./schema.js";

export type DecisionRef = { decision: string; version: number };
export type QuestionOrigin = { sessionID: string; messageID: string; callID: string };
export type HumanAnswer = QuestionOrigin & { input: unknown; answers: string[][]; sha256: string };
export type DecisionInput = { key: string; question: string; owner: "gm" | "wizard" | "human"; reason: string; paths: string[]; options: Array<{ label: string; description: string }> };
export type DecisionVersion = DecisionInput & {
  version: number; status: "open" | "asking" | "unknown" | "resolved" | "cancelled" | "superseded";
  sequence: number; origin?: QuestionOrigin; receipt?: HumanAnswer; answer?: string; rationale?: string;
};
export type Decision = { id: string; current: number; versions: DecisionVersion[] };
export type Coordination = { version: 1; decisions: Record<string, Decision>; upgradedAtSequence?: number };
export const coordination = (w: Workflow): Coordination => {
  if (!w.coordination) throw new Error("Existing council needs explicit /rings-upgrade while stopped. History is preserved; do not start a replacement.");
  return w.coordination;
};
export const decisionVersion = (w: Workflow, id: string, version?: number): DecisionVersion => {
  const d = coordination(w).decisions[id];
  if (!d || version !== undefined && d.current !== version) throw new Error(`Decision ${id} is missing or has an obsolete version; inspect rings.status`);
  return d.versions[d.current - 1]!;
};
export const decisionRefs = (w: Workflow): DecisionRef[] => Object.values(w.coordination?.decisions ?? {}).map(d => ({ decision: d.id, version: d.current }));
const key = (p: string) => process.platform === "darwin" || process.platform === "win32" ? p.normalize("NFC").toUpperCase().toLowerCase().normalize("NFC") : p;
export const overlaps = (a: string, b: string) => key(a) === key(b) || key(a).startsWith(key(b) + "/") || key(b).startsWith(key(a) + "/");
export function checkedPaths(paths: string[]): string[] {
  return [...new Set(paths.map(p => {
    if (!p.trim() || isAbsolute(p) || p.split(/[\\/]/).includes("..") || /[\\*?[\]]/.test(p)) throw new Error("Decision paths must be explicit relative paths");
    const s = posix.normalize(p).replace(/\/+$/, "");
    if (!s || s === ".") throw new Error("Repository-root decision paths are not allowed");
    return s;
  }))];
}
export function requireDecisions(w: Workflow, refs: readonly DecisionRef[] = []): void {
  for (const r of refs) if (decisionVersion(w, r.decision, r.version).status !== "resolved") throw new Error(`Decision ${r.decision}@${r.version} is not resolved; only dependent work waits`);
}
export function dependenciesFor(w: Workflow, paths: readonly string[], explicit: readonly DecisionRef[] = []): DecisionRef[] {
  const refs = new Map(explicit.map(r => [r.decision, r]));
  for (const d of Object.values(w.coordination?.decisions ?? {})) {
    const v = d.versions[d.current - 1]!;
    if (paths.some(p => v.paths.some(q => overlaps(p, q)))) {
      if (refs.has(d.id) && refs.get(d.id)!.version !== d.current) throw new Error(`Decision ${d.id} dependency is obsolete`);
      refs.set(d.id, { decision: d.id, version: d.current });
    }
  }
  return [...refs.values()];
}
export function assignmentReady(w: Workflow, t: Assignment): boolean {
  if (t.supersededBy || !requirementReady(w, t.requirements)) return false;
  const investigation = t.dispute && w.concerns[t.dispute]?.decision;
  if (investigation) {
    try { decisionVersion(w, investigation.decision, investigation.version); } catch { return false; }
  }
  try { requireDecisions(w, dependenciesFor(w, t.writes, t.decisions)); return true; } catch { return false; }
}
export function obligationSatisfied(w: Workflow, t: Assignment, seen = new Set<string>()): boolean {
  if (seen.has(t.id)) return false;
  seen.add(t.id);
  if (t.supersededBy) { const next = w.assignments[t.supersededBy]; return !!next && next.revision === t.revision && obligationSatisfied(w, next, seen); }
  return t.state === "accepted" && assignmentReady(w, t);
}
/** New decision/reopening invalidates precisely the dependency closure, not unrelated checks. */
export function invalidateDecision(w: Workflow, id: string, paths: readonly string[]): void {
  const affected = new Set(Object.values(w.assignments).filter(t => t.revision === w.objectives.at(-1)!.revision && !t.supersededBy &&
    (t.decisions?.some(r => r.decision === id) || t.dispute && w.concerns[t.dispute]?.decision?.decision === id || t.writes.some(p => paths.some(q => overlaps(p, q))))).map(t => t.id));
  for (let size = -1; size !== affected.size;) {
    size = affected.size;
    for (const t of Object.values(w.assignments)) if (t.dependencies.some(d => affected.has(d)) || affected.has(w.actors[t.owner]?.assignment ?? "")) affected.add(t.id);
  }
  const reviews = new Set<string>();
  for (const t of Object.values(w.assignments)) if (affected.has(t.id)) {
    t.state = "stale"; t.changedAtSequence = w.sequence + 1;
    const sid = w.actors[t.actor]?.sessionID;
    if (sid && w.state === "active") w.cancellations[sid] = "pending";
    for (const d of Object.values(w.dispatches)) if (d.actor === t.actor) {
      if (d.state === "pending") d.state = "cancelled";
      else if (d.state === "starting") d.state = "uncertain";
    }
  }
  for (const r of Object.values(w.reviews)) if (r.decisions?.some(d => d.decision === id) || r.milestone === "acceptance") { r.state = "stale"; reviews.add(r.id); }
  for (const d of Object.values(w.dispatches)) if (d.reference && reviews.has(d.reference) && d.state === "pending") d.state = "cancelled";
  for (const m of Object.values(w.messages)) if (m.state === "pending" && (m.reference && (reviews.has(m.reference) || affected.has(m.reference)) || affected.has(w.actors[m.to]?.assignment ?? ""))) {
    m.state = "cancelled"; m.error = "superseded-by-decision";
  }
}
export function openDecision(w: Workflow, input: DecisionInput): void {
  if (!/^[a-z0-9][a-z0-9._-]{0,119}$/.test(input.key) || !input.question.trim() || !input.reason.trim()) throw new Error("Decision needs a stable key, question, and authority rationale");
  const ledger = coordination(w);
  const id = `decision-${input.key}`;
  if (ledger.decisions[id]) throw new Error(`Decision already exists: ${id}. Reuse it; reopening requires new evidence or an explicit changed requirement.`);
  const paths = checkedPaths(input.paths);
  const normalizedQuestion = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  for (const d of Object.values(ledger.decisions)) if (d.versions.some(v => normalizedQuestion(v.question) === normalizedQuestion(input.question))) throw new Error(`Question already belongs to existing ${d.id}; reuse its versioned decision`);
  for (const d of Object.values(ledger.decisions)) if (paths.some(p => d.versions[d.current - 1]!.paths.some(q => overlaps(p, q)))) throw new Error(`Decision paths overlap existing ${d.id}; reuse that decision`);
  if (input.owner === "human" && !input.options.length) throw new Error("A human question requires concrete options; custom answers remain available");
  ledger.decisions[id] = { id, current: 1, versions: [{ ...input, paths, version: 1, status: "open", sequence: w.sequence + 1 }] };
  invalidateDecision(w, id, paths);
}
export function reopenDecision(w: Workflow, id: string, version: number, reason: string): void {
  const v = decisionVersion(w, id, version);
  if (["asking", "unknown"].includes(v.status)) throw new Error("Question admission is pending/unknown; reconcile its native receipt before reopening");
  if (!reason.trim()) throw new Error("Reopening needs new evidence or changed requirement");
  v.status = "superseded";
  const d = coordination(w).decisions[id]!;
  d.current++;
  const { origin: _o, receipt: _r, answer: _a, rationale: _why, ...input } = v;
  d.versions.push({ ...input, version: d.current, status: "open", reason, sequence: w.sequence + 1 });
  invalidateDecision(w, id, v.paths);
}
export const questionInput = (v: DecisionVersion) => ({ questions: [{ header: "Council decision", question: v.question, options: v.options }] });
export function beginQuestion(w: Workflow, id: string, version: number, origin: QuestionOrigin): void {
  const v = decisionVersion(w, id, version);
  if (v.owner !== "human" || v.status !== "open") throw new Error("Question already pending, resolved or unknown; do not ask again. Delegated decisions belong to GM/Wizards.");
  if (origin.sessionID !== w.root || !origin.messageID || !origin.callID) throw new Error("Only original Ash can ask with a native call identity");
  if (Object.values(coordination(w).decisions).some(d => d.versions.some(v => ["asking", "unknown"].includes(v.status)))) throw new Error("A human question is already pending/unknown; resolve it before another dialog");
  if (Object.values(w.humanInputs).some(i => i.state === "pending")) throw new Error("Classify original input before questioning");
  v.origin = origin; v.status = "asking"; v.sequence = w.sequence + 1;
}
export function answerReceipt(origin: QuestionOrigin, input: unknown, output: unknown): HumanAnswer {
  const answers = (output as { answers?: unknown } | undefined)?.answers;
  if (!Array.isArray(answers) || answers.length !== 1 || !Array.isArray(answers[0]) || answers[0].length !== 1 || typeof answers[0][0] !== "string" || !answers[0][0].trim())
    throw new Error("Native question did not supply one explicit answer; preserve unknown outcome, never infer from prose");
  return { ...origin, input, answers, sha256: createHash("sha256").update(JSON.stringify([origin, input, answers])).digest("hex") };
}
export function settleQuestion(w: Workflow, id: string, version: number, receipt: HumanAnswer): void {
  const v = decisionVersion(w, id, version);
  if (v.status === "resolved" && v.receipt?.sha256 === receipt.sha256) return;
  if (v.owner !== "human" || !["open", "asking", "unknown"].includes(v.status)) throw new Error("Human decision is not eligible for this receipt");
  if (receipt.sessionID !== w.root || !receipt.messageID || !receipt.callID) throw new Error("Receipt must belong to original Ash");
  if (v.origin && JSON.stringify(v.origin) !== JSON.stringify({ sessionID: receipt.sessionID, messageID: receipt.messageID, callID: receipt.callID })) throw new Error("Conflicting native question identity");
  const checked = answerReceipt({ sessionID: receipt.sessionID, messageID: receipt.messageID, callID: receipt.callID }, receipt.input, { answers: receipt.answers });
  if (checked.sha256 !== receipt.sha256) throw new Error("Native receipt hash mismatch");
  const nativeQuestions = (receipt.input as { questions?: Array<{ question?: string; options?: unknown }> })?.questions;
  if (nativeQuestions?.length !== 1 || nativeQuestions[0]?.question !== v.question || JSON.stringify(nativeQuestions[0]?.options) !== JSON.stringify(v.options)) throw new Error("Native question input does not match the decision");
  v.origin = { sessionID: receipt.sessionID, messageID: receipt.messageID, callID: receipt.callID };
  v.receipt = receipt; v.answer = receipt.answers[0]![0]!; v.status = "resolved"; v.sequence = w.sequence + 1;
}
function physicalPath(path: string): string {
  let parent = path;
  while (!lstatSync(parent, { throwIfNoEntry: false }) && dirname(parent) !== parent) parent = dirname(parent);
  return resolve(realpathSync(parent), relative(parent, path));
}
export function assertArtifactWrite(w: Workflow, actorID: string, resources: readonly string[]): void {
  const actor = w.actors[actorID];
  const t = actor?.assignment && w.assignments[actor.assignment];
  if (!t || !["running"].includes(t.state) || t.supersededBy) throw new Error("Artifact writes require a current running assignment; Ash/GM route edits to its owner");
  if (!assignmentReady(w, t)) throw new Error("Assignment depends on an unresolved/obsolete decision");
  assertRepairAdmission(w, t.requirements);
  for (const resource of resources) {
    const physicalRoot = physicalPath(resolve(w.directory));
    const target = physicalPath(resolve(w.directory, resource));
    const p = relative(physicalRoot, target).replaceAll("\\", "/");
    if (p.startsWith("../") || isAbsolute(p) || !t.writes.some(q => {
      const scoped = relative(physicalRoot, physicalPath(resolve(w.directory, q))).replaceAll("\\", "/");
      return !scoped.startsWith("../") && (key(p) === key(scoped) || key(p).startsWith(key(scoped) + "/"));
    })) throw new Error(`Artifact write outside recorded assignment scope: ${p}`);
  }
}
export function assertCoordination(w: Workflow): void {
  const c = w.coordination;
  if (!c) return; // Supported historical schema-1 record; explicit upgrade adds the extension.
  if (c.version !== 1 || !c.decisions || Array.isArray(c.decisions)) throw new Error("Unsupported council decision contract; preserve history");
  for (const [id, d] of Object.entries(c.decisions)) {
    if (d.id !== id || !Number.isSafeInteger(d.current) || d.current < 1 || d.versions.length !== d.current) throw new Error("Invalid decision version chain");
    for (let i = 0; i < d.versions.length; i++) {
      const v = d.versions[i]!;
      if (v.version !== i + 1 || !["gm", "wizard", "human"].includes(v.owner) || !["open", "asking", "unknown", "resolved", "cancelled", "superseded"].includes(v.status) || !v.question?.trim() || !v.reason?.trim() || !Number.isSafeInteger(v.sequence) || v.sequence <= 0) throw new Error("Invalid versioned decision");
      checkedPaths(v.paths);
      if (v.status === "resolved" && (!v.answer?.trim() || v.owner === "human" && !v.receipt)) throw new Error("Decision resolution lacks authoritative answer provenance");
      if (v.receipt && answerReceipt({sessionID:v.receipt.sessionID,messageID:v.receipt.messageID,callID:v.receipt.callID},v.receipt.input,{answers:v.receipt.answers}).sha256 !== v.receipt.sha256) throw new Error("Invalid native decision receipt");
    }
  }
}


/** Bounded orientation only. Full immutable receipts stay in rings.status. */
export function decisionSummary(w: Workflow) {
  const all = Object.values(w.coordination?.decisions ?? {});
  return { contract: w.coordination?.version ?? "upgrade-required", omitted: Math.max(0, all.length - 8), current: all.slice(-8).map(d => {
    const v = d.versions[d.current - 1]!;
    return { id: d.id, version: d.current, owner: v.owner, status: v.status, question: v.question.slice(0, 240), answer: v.answer?.slice(0, 240), paths: v.paths.slice(0, 8), receipt: v.receipt ? { messageID: v.receipt.messageID, callID: v.receipt.callID, sha256: v.receipt.sha256 } : undefined };
  }) };
}

/** Accept only a native tool part, never quoted user/model answer prose. */
export function receiptFromNativePart(value: unknown, origin: QuestionOrigin): HumanAnswer {
  const p = value as { type?: string; name?: string; id?: string; state?: { status?: string; input?: unknown; metadata?: { answers?: unknown; ringsDecisionAnswer?: HumanAnswer } } } | undefined;
  if (!p || p.type !== "tool" || p.id !== origin.callID || !["question", "rings_decision_ask"].includes(p.name ?? "")) throw new Error("Exact native question tool identity required");
  const s = p.state, saved = s?.metadata?.ringsDecisionAnswer;
  if (!s || s.status !== "completed" && !saved) throw new Error("No completed native question or persisted native answer progress; outcome remains unknown");
  if (saved) {
    const expected = answerReceipt(origin, saved.input, { answers: saved.answers });
    if (expected.sha256 !== saved.sha256 || saved.sessionID !== origin.sessionID || saved.messageID !== origin.messageID || saved.callID !== origin.callID) throw new Error("Conflicting native answer provenance");
    return saved;
  }
  return answerReceipt(origin, s.input, s.metadata);
}


/** Only typed native pre-admission denials/dismissal are known cancellation. */
export function questionFailureStatus(error: unknown): "cancelled" | "unknown" {
  let current = error;
  for (let n = 0; n < 5 && current && typeof current === "object"; n++) {
    const e = current as { _tag?: string; error?: unknown };
    if (["QuestionTool.CancelledError", "Permission.BlockedError", "Permission.DeclinedError", "Permission.CorrectedError"].includes(e._tag ?? "")) return "cancelled";
    current = e.error;
  }
  return "unknown";
}
