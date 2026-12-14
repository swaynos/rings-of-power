import { contentHash } from "./continuity.js";
import { requirementState } from "./goals.js";
import { revision, type Workflow } from "./schema.js";

export type ProgressSignal = { signature: string; requirement: string; action: "dispatch" | "accept" | "adopt" | "diagnose" | "reserved" | "finalize"; next: string };
export type ProgressReceipt = { signature: string; requirement: string; action: ProgressSignal["action"]; sequence: number };
export type AutomaticDiagnosis = { concern: string; assignment: string; signature: string; sequence: number };

/** An event-driven ownership check, not a second scheduler. Transport, status
 * receipts and a model merely ending a turn are deliberately not progress. */
export function progressSignal(w: Workflow): ProgressSignal | undefined {
  if (w.state !== "active" || !w.goal || !w.actors.gm?.sessionID ||
    Object.values(w.humanInputs).some(i => i.state === "pending") ||
    Object.keys(w.background).length || Object.values(w.cancellations).some(s => s !== "confirmed") ||
    Object.values(w.dispatches).some(d => ["starting", "uncertain"].includes(d.state))) return;
  const g = w.goal;
  const assignments = Object.values(w.assignments).filter(a => a.revision === revision(w) && !a.supersededBy);
  const dispatches = Object.values(w.dispatches).filter(d => d.revision === revision(w) && d.generation === w.generation && d.parent === "gm" && d.state === "pending");
  const signature = contentHash(JSON.stringify({
    source: g.sourceHash, candidate: g.candidate, generation: w.generation,
    requirements: g.requirements, waits: g.waits, recoveries: g.recoveries,
    evidence: Object.values(w.evidence).map(e => [e.id, e.result, e.claims]),
    assignments: assignments.map(a => [a.id, a.state, a.scopeVersion, a.evidence, a.changedAtSequence]),
    reviews: Object.values(w.reviews).map(r => [r.id, r.state]),
    concerns: Object.values(w.concerns).map(c => [c.id, c.disposition, c.dispositionVersion, c.acknowledged]),
    decisions: Object.values(w.coordination?.decisions ?? {}).map(d => [d.id, d.current, d.versions.at(-1)?.status]),
    dispatches: dispatches.map(d => d.id),
  }));
  const signal = (requirement: string, action: ProgressSignal["action"], next: string): ProgressSignal => ({ signature, requirement, action, next });
  if (dispatches.length) return signal("objective", "dispatch", `Admit the existing safe pending dispatches from this registered parent with rings.continue: ${dispatches.map(d => d.id).join(", ")}. Do not start replacements or replay unknown admissions.`);
  const reported = assignments.find(a => a.state === "reported");
  if (reported) return signal(reported.requirements?.[0] ?? "objective", "accept", `Inspect native quiescence and current evidence, then accept or rework the existing result ${reported.id}. A reported child does not fence its parent.`);
  if (assignments.some(a => a.state === "running" || a.state === "pending") ||
    Object.values(w.reviews).some(r => r.revision === revision(w) && r.state === "pending")) return;
  const acceptedWizard = assignments.find(a => a.state === "accepted" && w.actors[a.actor]?.role === "wizard" && a.dispute && w.concerns[a.dispute]?.disposition === "unresolved");
  if (acceptedWizard) return signal(acceptedWizard.requirements?.[0] ?? "objective", "adopt", `Adopt the accepted Wizard findings in concern ${acceptedWizard.dispute} with a reasoned disposition and resolve its linked decision before dependent work. Do not return the same technical question to the human.`);
  const recovery = Object.values(g.recoveries).find(r => r.state === "running" &&
    !["waiting", "exhausted"].includes(requirementState(w, r.requirement).state));
  if (recovery) return signal(recovery.requirement, "diagnose", `Reconcile existing recovery ${recovery.id} for ${recovery.requirement}@${g.requirements[recovery.requirement]!.version} before final acceptance. Component evidence without claims cannot finish its requirement. After accepting the component, perform a fresh permitted check and record rings.evidence claims bound to this exact requirement/version/current candidate/purpose; a repaired passing behavior names exact prior negative IDs in resolves. Then finish this existing episode with those fresh evidence IDs and an honest progress judgment. Preserve failures and authority limits; do not relabel component evidence, replay an unknown operation, invent a human gate or open a replacement episode for a known validation refusal. Advance independent work even if the episode made no progress.`);
  let outstanding = Object.values(g.requirements).filter(r => r.required && !["satisfied", "waiting", "exhausted"].includes(requirementState(w, r.id).state));
  // The root is the aggregate delivery outcome. A precise required wait is not
  // an invitation to repeatedly re-evaluate it after independent work finishes.
  if (Object.values(g.requirements).some(r => r.required && requirementState(w, r.id).state === "waiting"))
    outstanding = outstanding.filter(r => r.id !== "objective" || requirementState(w, r.id).state === "failed");
  const next = outstanding[0];
  if (next?.purpose === "approval") return signal(next.id, "reserved", "This requirement explicitly reserves original-human approval. Reuse its exact registered decision/version and native receipt path, once; a Wizard cannot grant approval. Preserve the unfinished outcome and advance independent work.");
  if (next) return signal(next.id, "diagnose", `Sauron owns unmet ${next.id}@${next.version}: ${requirementState(w, next.id).reason}. Reuse settled decisions. Diagnose a known defect/setup failure and admit bounded recovery, or use an independent Wizard for unresolved measurement/design ambiguity. Continue independent work. Ask the human only for an actually reserved decision or missing external input, represented by its exact wait; never ask for a fresh session, pasted plan, rubric confirmation or routine permission.`);
  if (Object.values(g.requirements).filter(r => r.required).every(r => requirementState(w, r.id).state === "satisfied"))
    return signal("objective", "finalize", "The required outcomes are satisfied. Verify fresh integrated evidence after component acceptance, complete current Three review opportunities and accept the same exact candidate. A status report or plan is not delivery.");
}
