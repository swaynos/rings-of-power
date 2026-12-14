import { createHash } from "node:crypto";
import type { AutomaticDiagnosis, ProgressReceipt } from "./progress.js";
import type { Evidence, Objective, Workflow } from "./schema.js";
import { decisionVersion } from "./decisions.js";

export type GoalClaim = { requirement: string; version: number; candidate: string; purpose: "behavior" | "assessment" | "report"; resolves?: string[] };
export type Requirement = { id: string; version: number; source: string; text: string; criterion: string; purpose: "behavior" | "assessment" | "approval"; required: boolean; dependencies: string[]; approval?: { decision: string; version: number }; created: number };
export type Recovery = { inheritedFrom?: string; id: string; requirement: string; classification: "defect" | "measurement" | "setup"; hypothesis: string; change: string; expected: string; sequence: number; state: "running" | "finished"; evidence?: string[]; progress?: boolean; rationale?: string; finishedAt?: number };
export type GoalWait = { kind: "human" | "external" | "authorization" | "unknown"; owner: string; condition: string; reason: string; decision?: { decision: string; version: number }; sequence: number };
export type Goal = { progress?: ProgressReceipt; diagnoses?: Record<string, AutomaticDiagnosis>; version: 1; kind: "delivery" | "assessment"; source: string; specification: string; sourceHash: string; requirements: Record<string, Requirement>; candidate?: string; candidates: Array<{ identity: string; predecessor?: string; rationale: string; sequence: number }>; waits: Record<string, GoalWait>; recoveries: Record<string, Recovery>; policy: { perRequirement: number; total: number; nonprogress: number }; outcome: "open" | "waiting" | "exhausted" | "succeeded"; closures: Array<{ artifact: string; sequence: number; revision: number; reason: string }>; revision: number };
const nonempty = (s: string, name: string) => { if (typeof s !== "string" || !s.trim()) throw new Error(`${name} must not be empty`); return s; };
export const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export function newGoal(o: Omit<Objective, "revision">, sequence = 1, revision = 1): Goal {
  const kind = o.kind ?? "delivery";
  for (const r of o.references ?? []) if (!r.source?.trim() || digest(r.text) !== r.sha256) throw new Error("Goal reference content/hash mismatch");
  const specification = JSON.stringify({ source: o.source, text: o.text, interpretation: o.interpretation, constraints: o.constraints, acceptance: o.acceptance, references: o.references ?? [] });
  return { version: 1, kind, source: o.source, specification, sourceHash: digest(specification), revision,
    requirements: { objective: { id: "objective", version: revision, source: o.source, text: o.text, criterion: o.acceptance, purpose: kind === "assessment" ? "assessment" : "behavior", required: true, dependencies: [], created: sequence } },
    candidates: [], waits: {}, recoveries: {}, policy: { perRequirement: 3, total: 12, nonprogress: 2 }, outcome: "open", closures: [] };
}
export function goal(w: Workflow): Goal {
  if (!w.goal) throw new Error("Goal contract upgrade required before acceptance. Preserve history; original human may use /rings-upgrade while stopped, or /rings-recover for a prematurely closed council.");
  return w.goal;
}
export function requirement(w: Workflow, id: string): Requirement {
  const r = goal(w).requirements[id]; if (!r) throw new Error(`Unknown goal requirement ${id}`); return r;
}
export function addRequirement(w: Workflow, input: Omit<Requirement, "id" | "version" | "source" | "created"> & { key: string }): void {
  const g = goal(w); if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(input.key)) throw new Error("Requirement needs a stable key");
  if (g.requirements[input.key]) throw new Error("Requirement already exists. GM cannot remove, rename or weaken a registered criterion; only an original human correction changes requirements.");
  nonempty(input.text, "Requirement"); nonempty(input.criterion, "Criterion");
  if (Object.values(g.requirements).some(r => r.criterion.trim().toLowerCase() === input.criterion.trim().toLowerCase())) throw new Error("Equivalent criterion already registered; reuse its requirement ID");
  for (const d of input.dependencies) requirement(w, d);
  const behaviorDependency = (id: string): boolean => {
    const dependency = requirement(w, id);
    return dependency.purpose === "behavior" || dependency.dependencies.some(behaviorDependency);
  };
  if (g.kind === "assessment" && input.required && (input.purpose === "behavior" || input.dependencies.some(behaviorDependency))) throw new Error("An original assessment-only goal cannot acquire a required product-conformance gate, directly or through dependencies. Register completion/accuracy of the actual assessment with purpose=assessment; preserve a failing subject observation with purpose=behavior without making product conformance mandatory. Only an explicit human objective change can request delivery.");
  if (input.purpose === "approval" && !input.approval) throw new Error("Approval requirement needs the existing human-owned decision/version");
  if (input.approval && decisionVersion(w, input.approval.decision, input.approval.version).owner !== "human") throw new Error("Approval cannot be delegated to GM");
  const { key, ...fields } = input;
  g.requirements[key] = { ...fields, dependencies: [...input.dependencies], id: key, version: g.revision, source: g.source, created: w.sequence + 1 };
}
export function candidate(w: Workflow, identity: string, rationale: string): void {
  const g = goal(w); nonempty(identity, "Candidate identity"); nonempty(rationale, "Candidate rationale");
  if (g.candidate === identity) return;
  if (g.candidates.some(c => c.identity === identity)) throw new Error("Candidate identity already historical; do not recycle an invalidated identity");
  if (Object.values(g.recoveries).some(r => r.state === "running") && !g.candidate) {
    const observed = [...new Set(Object.values(w.evidence).filter(e => e.result !== "pass").flatMap(e => e.claims?.map(c => c.candidate) ?? []))];
    if (!observed.includes(identity)) throw new Error(`Register an already-observed failed candidate first, then its successor. Existing negative-observation candidates: ${observed.join(", ") || "none; record the actual baseline before repair"}`);
  }
  g.candidates.push({ identity, predecessor: g.candidate, rationale, sequence: w.sequence + 1 }); g.candidate = identity; g.outcome = Object.keys(g.waits).length ? "waiting" : "open";
}
export function validateClaims(w: Workflow, e: Evidence): void {
  for (const c of e.claims ?? []) {
    const r = requirement(w, c.requirement);
    if (c.version !== r.version) throw new Error(`Obsolete requirement ${r.id}@${c.version}; current ${r.version}`);
    nonempty(c.candidate, "Claim candidate");
    if (!["behavior", "assessment", "report"].includes(c.purpose)) throw new Error("Invalid claim purpose");
    if (gCandidate(w) && !goal(w).candidates.some(x => x.identity === c.candidate)) throw new Error("Claim candidate is not in the registered candidate lineage");
    for (const id of c.resolves ?? []) {
      const old = w.evidence[id];
      if (!old || old.sequence >= e.sequence || old.result === "pass" || !old.claims?.some(x => x.requirement === r.id && x.version === r.version && x.purpose === c.purpose)) throw new Error(`Resolution ${id} is not an earlier negative observation of the same requirement/version/purpose ${r.id}@${r.version}/${c.purpose}. Candidate predecessors are allowed; this is not a cross-candidate restriction. Required outcome purpose remains ${r.purpose}; an assessment/report cannot resolve a behavior failure. Preserve the old record, inspect its actual claim scope, and use a fresh matching-purpose observation, never a waiver or relabeling.`);
      if (e.result !== "pass") throw new Error("Only a passing observation of the same claim purpose can resolve its negative evidence; supported assessment corrections resolve assessment accounting, never the underlying product failure");
      if (!Object.values(goal(w).recoveries).some(x => x.requirement === r.id && x.sequence < e.sequence && (x.finishedAt === undefined || x.finishedAt > old.sequence))) throw new Error("Resolve a required failure through a recorded bounded goal_recovery episode before recording its corrected pass. Use measurement recovery for a mistaken assessment claim, preserving the raw finding; renaming assignments does not bypass recovery accounting");
    }
  }
}
const gCandidate = (w: Workflow) => goal(w).candidate;
export function requirementState(w: Workflow, id: string, identity = goal(w).candidate, seen = new Set<string>()): { state: "satisfied" | "failed" | "unverified" | "waiting" | "recovering" | "exhausted"; evidence: string[]; reason: string } {
  const g = goal(w), r = requirement(w, id);
  if (seen.has(id)) throw new Error("Requirement dependency cycle"); seen.add(id);
  const deps = r.dependencies.map(d => requirementState(w, d, identity, new Set(seen)));
  if (deps.some(d => d.state !== "satisfied")) return { state: "unverified", evidence: [], reason: "Requirement dependencies remain unsatisfied" };
  if (r.purpose === "approval") {
    let v; try { v = r.approval && decisionVersion(w, r.approval.decision, r.approval.version); } catch { /* Obsolete approval is unresolved, never inherited. */ }
    const ok = !!identity && v?.owner === "human" && v.status === "resolved" && !!v.receipt && v.answer === `Approve ${identity}` && v.question.includes(identity);
    return { state: ok ? "satisfied" : g.waits[id] ? "waiting" : "unverified", evidence: [], reason: ok ? "Exact-candidate original-human approval receipt" : `Native approval must explicitly answer Approve ${identity ?? "<candidate>"}; neither council review nor report evidence substitutes` };
  }
  const observations = Object.values(w.evidence).filter(e => e.revision === w.objectives.at(-1)!.revision && e.claims?.some(c => c.requirement === id && c.version === r.version && c.purpose === r.purpose));
  const passing = observations.filter(e => e.result === "pass" && e.claims?.some(c => c.requirement === id && c.version === r.version && c.purpose === r.purpose && c.candidate === identity));
  const resolved = new Set(passing.flatMap(e => e.claims?.filter(c => c.requirement === id && c.candidate === identity && c.purpose === r.purpose).flatMap(c => c.resolves ?? []) ?? []));
  const negative = observations.filter(e => e.result !== "pass" && !resolved.has(e.id));
  if (passing.length && !negative.length) return { state: "satisfied", evidence: passing.map(e => e.id), reason: "Applicable positive evidence; all recorded current-criterion negatives explicitly resolved" };
  const episodes = Object.values(g.recoveries).filter(x => x.requirement === id);
  const running = episodes.some(x => x.state === "running");
  const exhausted = episodes.length >= g.policy.perRequirement || Object.keys(g.recoveries).length >= g.policy.total;
  const state = g.waits[id] ? "waiting" : running ? "recovering" : exhausted ? "exhausted" : negative.some(e => e.result === "fail") ? "failed" : "unverified";
  return { state, evidence: negative.map(e => e.id), reason: g.waits[id]?.condition ?? (negative.length ? "Negative required-outcome observations remain unresolved; accuracy of their report cannot satisfy this requirement" : "No applicable positive evidence for the required claim and candidate") };
}
export function assertRepairAdmission(w: Workflow, ids: string[] = ["objective"]): void {
  if (!w.goal) return;
  for (const id of ids) {
    const r = requirement(w, id);
    const negative = Object.values(w.evidence).filter(e => e.revision === w.objectives.at(-1)!.revision && e.result !== "pass" && e.claims?.some(c => c.requirement === id && c.version === r.version && c.purpose === r.purpose));
    if (negative.length && requirementState(w, id).state !== "satisfied" && !Object.values(w.goal.recoveries).some(x => x.requirement === id && x.state === "running")) throw new Error(`Requirement ${id} has an unmet observed gate. GM must admit a bounded goal_recovery episode before further repair writes or rework; a new assignment cannot bypass the budget.`);
  }
}
export function requirementReady(w: Workflow, ids: string[] = ["objective"]): boolean {
  if (!w.goal) return true; // Historical execution remains readable; final acceptance still demands upgrade.
  return ids.every(id => { requirement(w, id); const s = requirementState(w, id); return !["waiting", "exhausted"].includes(s.state); });
}
export function assertGoalAcceptance(w: Workflow, artifact: string, selected: string[]): void {
  const g = goal(w); const identity = g.candidate ?? artifact;
  if (identity !== artifact) throw new Error(`Acceptance artifact must be the current goal candidate ${identity}, not a renamed status report`);
  const unresolved = Object.values(g.requirements).filter(r => r.required).flatMap(r => {
    const s = requirementState(w, r.id, identity);
    if (s.state !== "satisfied") return [`${r.id}@${r.version}: ${s.state}: ${s.reason}`];
    if (r.purpose !== "approval" && !s.evidence.some(id => selected.includes(id))) return [`${r.id}@${r.version}: applicable requirement evidence not selected`];
    return [];
  });
  if (unresolved.length) throw new Error(`Original goal remains unmet. Do not substitute a passing report, remove requirements, or select around a failure. ${unresolved.join("; ")}. Diagnose with goal_recovery, repair within authority, or record a precise goal_wait.`);
  if (Object.values(g.recoveries).some(r => r.state === "running")) throw new Error("Finish recorded recovery episodes before goal acceptance");
}
export function recoveryBegin(w: Workflow, id: string, input: Omit<Recovery, "id" | "sequence" | "state">): void {
  const g = goal(w), r = requirement(w, input.requirement);
  if (r.purpose === "approval" || g.waits[r.id]) throw new Error("A human/external/unknown gate requires its recorded wake condition, not automatic repair");
  if (!["defect", "measurement", "setup"].includes(input.classification)) throw new Error("Unknown recovery classification");
  for (const key of ["hypothesis", "change", "expected"] as const) nonempty(input[key], key);
  const episodes = Object.values(g.recoveries).filter(x => x.requirement === r.id);
  if (episodes.some(x => x.state === "running")) throw new Error("An episode is already running; reuse it");
  if (episodes.length >= g.policy.perRequirement || Object.keys(g.recoveries).length >= g.policy.total) throw new Error("Recovery budget exhausted; original goal remains incomplete. Human policy change required; renaming work cannot reset the goal-wide budget.");
  const last = episodes.slice(-g.policy.nonprogress);
  if (last.length === g.policy.nonprogress && last.every(x => x.progress === false)) {
    const barrier = Math.max(...last.map(x => x.inheritedFrom ? 0 : x.finishedAt ?? x.sequence));
    const investigated = Object.values(w.assignments).some(t => {
      const concern = t.dispute ? w.concerns[t.dispute] : undefined;
      return w.actors[t.actor]?.role === "wizard" && t.state === "accepted" &&
        t.requirements?.includes(r.id) && (t.changedAtSequence ?? 0) > barrier &&
        !!concern && ["evidence", "change"].includes(concern.disposition) && concern.acknowledged &&
        (t.disputeVersion ?? 0) === concern.dispositionVersion - 1 &&
        t.evidence.some(id => {
          const e = w.evidence[id];
          return e?.result === "pass" && e.revision === w.objectives.at(-1)!.revision && e.sequence > barrier &&
            e.claims?.some(c => c.requirement === r.id && c.version === r.version &&
              ["assessment", "behavior"].includes(c.purpose) && (!g.candidate || c.candidate === g.candidate));
        });
    });
    if (!investigated) throw new Error("Repeated nonprogress requires a fresh accepted Wizard diagnosis, not another blind retry");
  }
  g.recoveries[id] = { ...input, id, sequence: w.sequence + 1, state: "running" }; g.outcome = Object.keys(g.waits).length ? "waiting" : "open";
}
export function recoveryFinish(w: Workflow, id: string, evidence: string[], progress: boolean, rationale: string): void {
  const g = goal(w), r = g.recoveries[id]; if (!r || r.state !== "running") throw new Error("No running recovery episode");
  nonempty(rationale, "Progress rationale");
  if (!evidence.length || evidence.some(id => !w.evidence[id] || w.evidence[id]!.sequence <= r.sequence || w.evidence[id]!.revision !== w.objectives.at(-1)!.revision)) throw new Error("Recovery finish requires new current evidence after its admission");
  const required = requirement(w, r.requirement);
  if (!g.candidate || !evidence.some(id => w.evidence[id]!.claims?.some(c => c.requirement === r.requirement && c.version === required.version && c.candidate === g.candidate && (!progress || c.purpose === required.purpose)))) throw new Error(`Recovery evidence must address its own requirement ${r.requirement}@${required.version}, current candidate ${g.candidate ?? "<undeclared>"}, and purpose ${progress ? required.purpose : "of the actual scoped nonprogress observation"}. Component evidence without claims, stale-candidate observations and assessment/report accuracy substituted for required behavior cannot finish a progress claim. After accepting the component, declare the observed candidate, perform a fresh permitted check and record claims for this exact requirement/version/current candidate/purpose, naming exact negative IDs in resolves on a repaired passing observation. An honest progress=false diagnosis may use its actual assessment/report purpose but still needs the current candidate; it never satisfies a behavior gate. Finish this existing episode; never relabel old evidence, waive a required linkage or start another episode for this known validation refusal.`);
  if (Object.values(w.assignments).some(t => t.requirements?.includes(r.requirement) && ["running", "pending"].includes(t.state))) throw new Error("Recovery work is still running; finish only after its native outcome is reconciled");
  r.state = "finished"; r.finishedAt = w.sequence + 1; r.evidence = [...evidence]; r.progress = progress; r.rationale = rationale;
  g.outcome = Object.keys(g.waits).length ? "waiting" : Object.keys(g.recoveries).length >= g.policy.total || Object.values(g.recoveries).filter(x => x.requirement === r.requirement).length >= g.policy.perRequirement ? "exhausted" : "open";
}
export function waitFor(w: Workflow, id: string, wait: Omit<GoalWait, "sequence">): void {
  requirement(w, id); for (const key of ["owner", "condition", "reason"] as const) nonempty(wait[key], key);
  if (!["human", "external", "authorization", "unknown"].includes(wait.kind)) throw new Error("Invalid wait kind");
  if (["human", "authorization"].includes(wait.kind) && (!wait.decision || decisionVersion(w, wait.decision.decision, wait.decision.version).owner !== "human")) throw new Error("Human/authorization wait must name its exact registered human decision/version");
  goal(w).waits[id] = { ...wait, sequence: w.sequence + 1 }; goal(w).outcome = "waiting";
}
export function wake(w: Workflow, id: string, evidence: string[], reason: string): void {
  const g = goal(w), wait = g.waits[id]; if (!wait) throw new Error("No waiting requirement"); nonempty(reason, "Wake reason");
  if (wait.kind === "unknown") throw new Error("Unknown effects require original-human native reconciliation before clearing their wait");
  if (!evidence.length || evidence.some(x => !w.evidence[x] || w.evidence[x]!.sequence <= wait.sequence)) throw new Error("Wake needs new evidence of the recorded condition, not elapsed time or another message");
  if (wait.kind === "human" || wait.kind === "authorization") {
    const v = wait.decision && decisionVersion(w, wait.decision.decision, wait.decision.version);
    if (!v || v.owner !== "human" || v.status !== "resolved" || !v.receipt || v.sequence <= wait.sequence) throw new Error("Human/authorization waits require the matching new original-human receipt, not an unrelated answer");
  }
  delete g.waits[id]; g.outcome = Object.keys(g.waits).length ? "waiting" : "open";
}
export function goalSummary(w: Workflow) {
  if (!w.goal) return { contract: "upgrade-required", outcome: "unverified" };
  return { contract: 1, kind: w.goal.kind, source: w.goal.source, sourceHash: w.goal.sourceHash, candidate: w.goal.candidate, outcome: w.goal.outcome, policy: w.goal.policy, episodes: Object.keys(w.goal.recoveries).length,
    requirements: Object.values(w.goal.requirements).map(r => ({ ...r, ...requirementState(w, r.id) })), waits: w.goal.waits, recoveries: w.goal.recoveries };
}
export function assertGoal(w: Workflow): void {
  const g = w.goal; if (!g) return;
  if (g.version !== 1 || !["delivery", "assessment"].includes(g.kind) || !["open", "waiting", "exhausted", "succeeded"].includes(g.outcome) || digest(g.specification) !== g.sourceHash || !g.requirements.objective?.required || g.revision !== w.objectives.at(-1)!.revision) throw new Error("Invalid goal contract or missing original objective");
  if (g.requirements.objective.purpose !== (g.kind === "delivery" ? "behavior" : "assessment")) throw new Error("Original objective purpose cannot be weakened by replanning");
  for (const n of Object.values(g.policy)) if (!Number.isSafeInteger(n) || n < 1 || n > 100) throw new Error("Invalid finite recovery policy");
  for (const [id, r] of Object.entries(g.requirements)) {
    if (id !== r.id || !r.criterion?.trim() || !r.source || !Number.isSafeInteger(r.version) || r.version < 1 || !["behavior", "assessment", "approval"].includes(r.purpose)) throw new Error("Invalid requirement");
    if (r.dependencies.some(d => !g.requirements[d] || d === id)) throw new Error("Invalid requirement dependency");
    const walk = (key: string, seen = new Set<string>()): void => { if (seen.has(key)) throw new Error("Requirement dependency cycle"); seen.add(key); for (const dep of g.requirements[key]!.dependencies) walk(dep, new Set(seen)); }; walk(id);
  }
}
