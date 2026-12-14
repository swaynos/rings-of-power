/** Lossless bounded status transport, not a lifecycle or permission decision. */
import { createHash } from "node:crypto";
export const statusSections = ["continuity", "goal", "goalStatus", "objective", "coordination", "authority", "actors", "assignments", "reviews", "concerns", "evidence", "pendingHuman", "dispatches", "messages", "cancellations", "background"] as const;
export type StatusQuery = { section?: string; id?: string; offset?: number; limit?: number; expectedSHA256?: string };
const record = (value: unknown): Record<string, any> => value && typeof value === "object" ? value as Record<string, any> : {};
const preview = (value: unknown, limit = 240) => typeof value === "string" ? value.slice(0, limit) : value;
export function boundedStatus(state: Record<string, any>, query: StatusQuery = {}) {
  const { section, id, offset = 0, limit = 4096 } = query;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 4096)
    throw new Error("Status offset must be a nonnegative integer; limit must be 1..4096");
  if (section) {
    if (!(statusSections as readonly string[]).includes(section)) throw new Error("Unknown status section; use an advertised section");
    let value: unknown = state[section] ?? null;
    if (id !== undefined) {
      const source = record(value);
      value = Array.isArray(value) ? value.find(item => record(item).id === id)
        : Object.hasOwn(source, id) ? source[id] : undefined;
      if (value === undefined) throw new Error("Unknown record ID in this workflow section");
    }
    const text = JSON.stringify(value);
    const sha256 = createHash("sha256").update(text).digest("hex");
    if (query.expectedSHA256 !== undefined && query.expectedSHA256 !== sha256) throw new Error("Status record changed; restart only this read at offset 0, never replay work or infer a combined snapshot");
    if (offset > text.length) throw new Error("Status offset exceeds this exact serialized record");
    const next = Math.min(text.length, offset + limit);
    return { workflow: state.workflow, state: state.state, revision: state.revision, view: "status-record-page", section, id, sha256, sequence: state.sequence,
      offset, nextOffset: next < text.length ? next : null, totalCharacters: text.length, complete: offset === 0 && next === text.length,
      text: text.slice(offset, next),
      limits: "Exact JSON text fragment, not a shortened record. Join consecutive pages with the same sha256 before parsing; pass expectedSHA256 on following pages to refuse a changed record. Status never grants execution, approval or new filesystem access." };
  }
  if (id !== undefined || query.offset !== undefined || query.limit !== undefined || query.expectedSHA256 !== undefined) throw new Error("Status id/offset/limit requires section");
  const full = JSON.stringify(state);
  if (full.length <= 10000) return state;
  const g = record(state.goalStatus), requirements = Array.isArray(g.requirements) ? g.requirements : [];
  const counts: Record<string, number> = {};
  for (const r of requirements) if (r.required) counts[String(r.state)] = (counts[String(r.state)] ?? 0) + 1;
  const evidence = Object.values(record(state.evidence)).sort((a, b) => record(b).sequence - record(a).sequence).slice(0, 4).map(record);
  return {
    view: "bounded-status-summary", incomplete: true, workflow: state.workflow, state: state.state, revision: state.revision, sequence: state.sequence, acceptedArtifact: preview(state.acceptedArtifact, 500),
    goalStatus: { kind: g.kind, outcome: g.outcome, candidate: preview(g.candidate, 500), candidateComplete: typeof g.candidate !== "string" || g.candidate.length <= 500,
      requiredOutcomeStates: counts, requirements: requirements.slice(0, 8).map(r => ({ id: preview(r.id, 160), version: r.version, purpose: r.purpose, required: r.required, state: r.state, evidence: r.evidence?.slice(-4) })),
      omittedRequirements: Math.max(0, requirements.length - 8), episodes: g.episodes },
    recentEvidence: evidence.map(e => ({ id: e.id, result: e.result, identity: preview(e.identity), behaviorPreview: preview(e.behavior, 400), limitsPreview: preview(e.limits, 160) })),
    sections: Object.fromEntries(statusSections.map(key => [key, Array.isArray(state[key]) ? state[key].length : Object.keys(record(state[key])).length])),
    readMore: 'Use this same native status tool with section="evidence" (optionally id="<exact ID>") or another advertised section, offset=0, limit=4096, then nextOffset until null, passing expectedSHA256 from the first page. No record was deleted. In a read-only turn use rings_control(action="status",section=...,id=...,offset=...,limit=...), never execute.',
    limits: "This summary is incomplete and is not artifact verification or approval. Retrieve full relevant records through status pages. Do not read tool-output cache paths, request broader filesystem permission, replay work or ask the human to repaste records merely because the workflow is large.",
  };
}
