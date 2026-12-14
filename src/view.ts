import { goalSummary } from "./goals.js";
import { decisionSummary } from "./decisions.js";
import { authority } from "./native-lifecycle.js";
import { revision, type Workflow } from "./schema.js";
/** Rebuilt from authoritative records at each native context preparation.
 * Bounded summaries orient a compacted actor; they do not replace full source
 * records or grant authority to historical assignments or participant prose. */
export function coordinationDigest(w: Workflow, actorID: string): string {
  const actor = w.actors[actorID];
  const related = Object.values(w.assignments).filter(t => actorID === "gm" || t.actor === actorID || t.owner === actorID)
    .sort((a, b) => (b.changedAtSequence ?? 0) - (a.changedAtSequence ?? 0) || a.id.localeCompare(b.id));
  const tasks = related.slice(0, 12).map(t => ({
    id: t.id, actor: t.actor, owner: t.owner, state: t.state, revision: t.revision,
    supersededBy: t.supersededBy, decisions: t.decisions, scopeVersion: t.scopeVersion, changedAtSequence: t.changedAtSequence, objective: t.objective.slice(0, 400),
    evidence: t.evidence.slice(-8),
  }));
  const evidence = Object.values(w.evidence).sort((a, b) => b.sequence - a.sequence || a.id.localeCompare(b.id)).slice(0, 8)
    .map(e => ({ id: e.id, reporter: e.reporter, revision: e.revision, result: e.result, identity: e.identity.slice(0, 200), sequence: e.sequence }));
  return `Authoritative Rings digest (recomputed, not a compaction summary): ${JSON.stringify({
    workflow: w.id, event: w.sequence, generation: w.generation, revision: revision(w), state: w.state,
    objective: w.objectives.at(-1), goal: goalSummary(w), authority: authority(w, actorID), decisions: decisionSummary(w), actor: actorID, assignment: actor?.assignment ?? null,
    originalHumanSources: w.objectives.slice(-3).map(o => ({ source: o.source, revision: o.revision })),
    pendingHumanSources: Object.entries(w.humanInputs).filter(([, i]) => i.state === "pending").map(([source]) => source),
    assignments: tasks, omittedAssignments: Math.max(0, related.length - tasks.length), recentEvidence: evidence,
  })}\nStale assignments and old-revision evidence are historical, not current instructions or acceptance. A participant message is not a human correction. Read rings.status for omitted/full records. Native admission, cancellation and write boundaries remain binding.`;
}
export function council(w: Workflow): string {
  const lines = [`## Rings Council: ${w.state}`, `Workflow: ${w.id} · schema ${w.schema} · objective ${revision(w)} · event ${w.sequence}`, "", `Objective: ${w.objectives.at(-1)!.text}`, "", `Goal progress (not runtime health): ${JSON.stringify(goalSummary(w))}`, "", "### Participants"];
  for (const a of Object.values(w.actors)) lines.push(`- ${a.id} (${a.role}): ${a.sessionID ? `[session](opencode://session/${a.sessionID})` : "not yet dispatched"}`);
  lines.push("", "### Decisions", JSON.stringify(w.coordination ?? { upgradeRequired: true }), "", "### Authority", JSON.stringify(Object.fromEntries(Object.keys(w.actors).map(id => [id, authority(w, id)]))));
  lines.push("", "### Outcomes");
  for (const a of Object.values(w.assignments)) lines.push(`- ${a.id}: ${a.state} — ${a.objective}; evidence: ${a.evidence.join(", ") || "none"}`);
  lines.push("", "### Reviews");
  for (const r of Object.values(w.reviews)) lines.push(`- ${r.id}: ${r.perspective} · ${r.milestone} · ${r.state} · ${r.artifact}${r.response ? " — " + r.response : r.missingReason ? " — " + r.missingReason : ""}`);
  lines.push("", "### Concerns");
  for (const c of Object.values(w.concerns)) lines.push(`- ${c.id}: ${c.disposition} · author ${c.author} · ${c.property} — ${c.claim}; rationale: ${c.rationale ?? "none"}; proposed resolution: ${c.resolution}; reopen if: ${c.reopen}; disposition proposal ${c.dispositionVersion} acknowledgement: ${c.acknowledged ? "received" : "not received"}${c.missingReason ? " (" + c.missingReason + ")" : ""}`);
  lines.push("", "### Evidence");
  for (const e of Object.values(w.evidence)) lines.push(`- ${e.id}: ${e.result} · ${e.artifact}@${e.identity} · ${e.method} · ${e.behavior}; limits: ${e.limits || "none reported"}${e.retainedFrom ? "; retained from " + e.retainedFrom + " for " + e.applicability?.assignment : ""}`);
  const uncertain = Object.values(w.dispatches).filter(d => ["pending", "starting", "uncertain", "failed"].includes(d.state));
  if (uncertain.length) lines.push("", "### Dispatch limits", ...uncertain.map(d => `- ${d.id}: ${d.state} — ${d.error ?? "inspect native session before retry"}`));
  const bound = new Set(Object.values(w.actors).flatMap(a => a.sessionID ? [a.sessionID] : []));
  const unbound = [...new Set(Object.values(w.dispatches).flatMap(d => d.observedSessions ?? []))].filter(id => !bound.has(id));
  if (unbound.length) lines.push("", "### Observed unbound native sessions", ...unbound.map(id => `- ${id}: cancellation ${w.cancellations[id] ?? "not yet confirmed"}; inspect before reconciliation`));
  for (const [id, state] of Object.entries(w.cancellations)) if (state !== "confirmed") lines.push(`- Cancellation ${id}: ${state}`);
  if (Object.keys(w.background).length) lines.push("", "### Background work", ...Object.entries(w.background).map(([id, job]) => `- ${id}: ${job.kind} owned by ${job.sessionID}; completion unconfirmed`));
  const late = Object.values(w.lateReports ?? {});
  if (late.length) lines.push("", `### Late observations (${late.length})`, ...late.slice(-5).map(r => `- ${r.assignment} from ${r.reporter}: ${r.report}; accepted outcome unchanged`));
  return lines.join("\n");
}
