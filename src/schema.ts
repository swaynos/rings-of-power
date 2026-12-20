import { assertGoal, type Goal, type GoalClaim } from "./goals.js";
import { createHash } from "node:crypto";
import { assertContinuity, type Continuity } from "./continuity.js";
import { assertCoordination, type Coordination, type DecisionRef } from "./decisions.js";

/** The only supported coordination contract. There are no legacy decoders. */
export const SCHEMA = 1 as const;
export const RELEASE = "1.2.0";
/** Store writer epoch is independent of immutable historical workflow schemas. */
export const STORE_SCHEMA = 2 as const;
export const perspectives = ["nenya", "vilya", "narya"] as const;
export type Perspective = typeof perspectives[number];
export type Role = "ash-nazg" | "game-master" | Perspective | "owner" | "worker" | "wizard";
export type Actor = { id: string; role: Role; sessionID?: string; parent: string; assignment?: string };
export type Objective = { kind?: "delivery" | "assessment"; references?: Array<{ source: string; text: string; sha256: string }>; revision: number; source: string; text: string; interpretation: string; constraints: string; acceptance: string };
export type EvidenceApplicability = { source: string; correction: string; assignment: string; rationale: string };
export type Evidence = { claims?: GoalClaim[]; decisions?: DecisionRef[]; id: string; revision: number; artifact: string; identity: string; method: string; result: "pass" | "fail" | "unverified"; behavior: string; limits: string; reporter: string; sequence: number; retainedFrom?: string; applicability?: EvidenceApplicability };
export type Assignment = { requirements?: string[]; reports?: Array<{ report: string; evidence: string[]; sequence: number; scopeVersion: number }>; decisions?: DecisionRef[]; scopeVersion?: number; scopeHistory?: Array<{ version: number; writes: string[]; decisions: DecisionRef[]; sequence: number }>; supersededBy?: string; supersessionReason?: string; disputeVersion?: number; id: string; actor: string; owner: string; revision: number; objective: string; boundaries: string; acceptance: string; dependencies: string[]; writes: string[]; state: "pending" | "running" | "reported" | "accepted" | "stale" | "blocked"; evidence: string[]; report?: string; changedAtSequence?: number; reworkedAtSequence?: number; dispute?: string };
export type Review = { decisions?: DecisionRef[]; id: string; milestone: "plan" | "change" | "acceptance"; artifact: string; revision: number; perspective: Perspective; question: string; state: "pending" | "answered" | "missing" | "unavailable" | "stale"; due: number; notifiedAt?: number; missingReason?: string; response?: string; concern?: string };
export type Concern = { kind?: "investigation" | "dispute"; decision?: DecisionRef; id: string; author: string; revision: number; artifact: string; property: string; claim: string; evidence: string[]; resolution: string; reopen: string; disposition: "unresolved" | "evidence" | "change" | "tradeoff" | "superseded"; dispositionVersion: number; rationale?: string; decisionMaker?: string; acknowledged: boolean; responseDue?: number; notificationDue?: number; notifiedAt?: number; missingReason?: string; responses: Array<{ actor: string; text: string; proposal?: number }> };
export type Envelope = { id: string; from: string; to: string; kind: string; text: string; revision: number; generation: number; state: "pending" | "sending" | "delivered" | "cancelled"; nativeID: string; contentHash: string; reference?: string; error?: string };
/** Stable native IDs may only identify this exact immutable payload. */
export const envelopeContentHash = (m: Pick<Envelope, "id" | "nativeID" | "from" | "to" | "kind" | "text" | "revision" | "generation" | "reference">): string => createHash("sha256").update(JSON.stringify([m.id, m.nativeID, m.from, m.to, m.kind, m.text, m.revision, m.generation, m.reference ?? null])).digest("hex");
export type Dispatch = { id: string; actor: string; parent: string; text: string; revision: number; generation: number; state: "pending" | "starting" | "started" | "uncertain" | "failed" | "cancelled"; sessionID?: string; observedSessions?: string[]; reference?: string; error?: string };
export type LateReport = { id: string; assignment: string; reporter: string; revision: number; generation: number; report: string; evidence: string[]; observedAt: number };
export type ReceiptConflict = { delivery: "delivered" | "cancelled"; sequence: number };
export type NativeHumanReceipt = { aggregateID: string; enqueuedSequence: number; sequence: number; generation?: number; delivery: "queued" | "delivered" | "cancelled"; epoch: string; conflict?: ReceiptConflict };
export type RootStatusReceipts = {
  epoch: string;
  terminalSequence: number;
  boundary?: { nativeID: string; generation: number; sequence?: number };
  orphaned: Record<string, { delivery: "delivered" | "cancelled"; sequence: number; epoch: string; conflict?: ReceiptConflict }>;
  nonHumanIDs?: string[];
  problem?: string;
};
export type Workflow = { continuity?: Continuity; goal?: Goal; coordination?: Coordination; schema: typeof SCHEMA; id: string; root: string; directory: string; state: "active" | "stopped" | "closed"; generation: number; sequence: number; objectives: Objective[]; actors: Record<string, Actor>; assignments: Record<string, Assignment>; reviews: Record<string, Review>; concerns: Record<string, Concern>; evidence: Record<string, Evidence>; messages: Record<string, Envelope>; dispatches: Record<string, Dispatch>; cancellations: Record<string, string>; humanInputs: Record<string, { text: string; state: "pending" | "conversation" | "correction"; native?: NativeHumanReceipt }>; humanExecution: boolean; rootStatus?: RootStatusReceipts; background: Record<string, { sessionID: string; kind: string }>; acceptedArtifact?: string; lateReports?: Record<string, LateReport> };
export function assertCurrent(value: unknown): asserts value is Workflow {
  const w = value as Workflow;
  if (w?.continuity !== undefined) assertContinuity(w.continuity);
  if (!w || w.schema !== SCHEMA) throw new Error(`Unsupported Rings schema. Expected ${SCHEMA}. Preserve history and start a fresh workflow.`);
  if (!w.id || !w.root || !Array.isArray(w.objectives) || !w.objectives.length || !w.actors || !w.assignments || !w.reviews || !w.concerns || !w.evidence || !w.messages || !w.dispatches || !w.background || !w.humanInputs || !w.cancellations || !["active", "stopped", "closed"].includes(w.state)) throw new Error("Invalid current Rings workflow record");
  for (const c of Object.values(w.concerns)) {
    if (!Number.isSafeInteger(c.dispositionVersion) || c.dispositionVersion < 0 || (c.disposition !== "unresolved" && c.dispositionVersion === 0)) throw new Error("Concern requires its disposition version; old development records are unsupported");
    if (!Array.isArray(c.responses) || c.responses.some(r => r.proposal !== undefined && (!Number.isSafeInteger(r.proposal) || r.proposal < 0 || r.proposal > c.dispositionVersion))) throw new Error("Concern response requires a valid proposal version");
  }
  for (const m of Object.values(w.messages)) if (typeof m.contentHash !== "string" || !/^[a-f0-9]{64}$/.test(m.contentHash)) throw new Error("Envelope requires its immutable content hash; old development records are unsupported");
  for (const a of Object.values(w.assignments)) if (!Number.isInteger(a.changedAtSequence) || a.changedAtSequence! <= 0) throw new Error("Assignment requires its mutation sequence; old development records are unsupported");
  for (const a of Object.values(w.assignments)) if (a.reworkedAtSequence !== undefined && (!Number.isInteger(a.reworkedAtSequence) || a.reworkedAtSequence <= 0)) throw new Error("Assignment rework requires a valid observation barrier");
  for (const e of Object.values(w.evidence)) if (!Number.isInteger(e.sequence) || e.sequence <= 0) throw new Error("Evidence requires its original observation sequence; old development records are unsupported");
  const positive = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
  const validConflict = (c: ReceiptConflict | undefined) => c === undefined || !!c && typeof c === "object" && positive(c.sequence) && ["delivered", "cancelled"].includes(c.delivery);
  if (w.rootStatus !== undefined) {
    const s = w.rootStatus;
    if (!s || typeof s !== "object" || typeof s.epoch !== "string" || !s.epoch || !Number.isSafeInteger(s.terminalSequence) || s.terminalSequence < 0
      || !s.orphaned || typeof s.orphaned !== "object" || Array.isArray(s.orphaned) || Object.keys(s.orphaned).length > 64) throw new Error("Invalid native root status receipt ledger");
    if (s.nonHumanIDs !== undefined && (!Array.isArray(s.nonHumanIDs) || s.nonHumanIDs.length > 64 || s.nonHumanIDs.some(id => typeof id !== "string" || !id))) throw new Error("Invalid native non-human receipt exclusions");
    if (s.boundary !== undefined && (!s.boundary || typeof s.boundary !== "object" || typeof s.boundary.nativeID !== "string" || !s.boundary.nativeID.startsWith("msg_")
      || !Number.isSafeInteger(s.boundary.generation) || s.boundary.generation < 0 || s.boundary.generation > w.generation
      || s.boundary.sequence !== undefined && !positive(s.boundary.sequence))) throw new Error("Invalid native Stop boundary receipt");
    for (const r of Object.values(s.orphaned)) if (!r || typeof r !== "object" || !positive(r.sequence) || !["delivered", "cancelled"].includes(r.delivery) || typeof r.epoch !== "string" || !r.epoch || !validConflict(r.conflict)) throw new Error("Invalid orphaned native input receipt");
  }
  for (const input of Object.values(w.humanInputs)) if (input.native !== undefined) {
    const r = input.native;
    if (!r || typeof r !== "object" || !w.rootStatus || r.aggregateID !== w.root || !positive(r.enqueuedSequence) || !positive(r.sequence) || r.sequence < r.enqueuedSequence
      || typeof r.epoch !== "string" || !r.epoch || !["queued", "delivered", "cancelled"].includes(r.delivery) || !validConflict(r.conflict)
      || r.delivery === "queued" && r.sequence !== r.enqueuedSequence
      || r.delivery !== "queued" && r.sequence <= r.enqueuedSequence
      || r.conflict !== undefined && (r.delivery === "queued" || r.conflict.delivery === r.delivery)
      || r.conflict !== undefined && r.conflict.sequence <= r.enqueuedSequence
      || r.generation !== undefined && (!Number.isSafeInteger(r.generation) || r.generation < 0 || r.generation > w.generation)) throw new Error("Invalid original-human native delivery receipt");
  }
}
export const revision = (w: Workflow) => w.objectives.at(-1)!.revision;
export function invariant(w: Workflow): void {
  assertCurrent(w);
  for (const m of Object.values(w.messages)) if (m.contentHash !== envelopeContentHash(m)) throw new Error("Envelope content changed under a stable native ID");
  assertCoordination(w);
  assertGoal(w);
  const actors = Object.values(w.actors);
  if (actors.filter(a => a.role === "ash-nazg").length !== 1 || w.actors.ash?.sessionID !== w.root) throw new Error("One original Ash-nazg identity is required");
  for (const role of ["game-master", ...perspectives]) if (actors.filter(a => a.role === role).length > 1) throw new Error(`Duplicate persistent identity: ${role}`);
  for (const actor of actors) if (Object.values(w.dispatches).filter(d => d.actor === actor.id && ["pending", "starting", "uncertain"].includes(d.state)).length > 1) throw new Error("Actor has multiple outstanding native creations");
  const sessions = actors.flatMap(a => a.sessionID ? [a.sessionID] : []);
  if (new Set(sessions).size !== sessions.length) throw new Error("Two actors share a session");
  for (const a of Object.values(w.assignments)) {
    if (a.supersededBy && (!w.assignments[a.supersededBy] || a.supersededBy === a.id || !a.supersessionReason?.trim())) throw new Error("Invalid assignment supersession");
    const chain = new Set<string>([a.id]); let replacement = a.supersededBy;
    while (replacement) { if (chain.has(replacement)) throw new Error("Assignment supersession cycle"); chain.add(replacement); replacement = w.assignments[replacement]?.supersededBy; }
    if (!w.actors[a.actor] || !w.actors[a.owner]) throw new Error("Assignment actor is missing");
    if (a.evidence.some(id => !w.evidence[id] || (w.evidence[id]!.retainedFrom && w.evidence[id]!.applicability?.assignment !== a.id))) throw new Error("Assignment evidence is missing or retained for another outcome");
    if (a.state === "accepted" && (a.revision !== revision(w) || !a.evidence.length || a.evidence.some(id => !w.evidence[id] || w.evidence[id]!.revision !== revision(w) || w.evidence[id]!.result !== "pass" || w.evidence[id]!.sequence <= (a.reworkedAtSequence ?? 0)))) throw new Error("Acceptance requires current evidence");
  }
  for (const e of Object.values(w.evidence)) {
    if (e.retainedFrom) {
      const original = w.evidence[e.retainedFrom]; const applies = e.applicability;
      if (!original || original.revision !== e.revision - 1 || !applies?.source?.trim() || !applies.correction?.trim() || !applies.rationale?.trim() || !w.assignments[applies.assignment]) throw new Error("Retained evidence requires explicit correction provenance and assignment applicability");
      for (const field of ["artifact", "identity", "method", "result", "behavior", "limits", "reporter", "sequence"] as const) if (e[field] !== original[field]) throw new Error("Retained evidence cannot change the original observation");
    } else if (e.applicability) throw new Error("Evidence applicability requires a retained observation link");
  }
  for (const c of Object.values(w.concerns)) if (c.disposition !== "unresolved" && !c.rationale) throw new Error("Concern disposition requires a rationale");
}
