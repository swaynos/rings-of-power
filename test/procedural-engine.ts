/** Fixture adapter for pre-goal procedural tests. Their scripted observations assert
 * the fixture objective, so attach that assertion explicitly. Goal semantics and
 * negative cases import production Engine directly in goal-contract.test.ts. */
import { Engine as ProductionEngine } from "../src/engine.js";
import type { Evidence } from "../src/schema.js";
export { stable } from "../src/engine.js";
export class Engine extends ProductionEngine {
  override evidence(id: string, session: string, op: string, input: Omit<Evidence, "id" | "revision" | "reporter" | "sequence" | "retainedFrom" | "applicability">) {
    const w = this.store.get(id)!; const r = w.goal?.requirements.objective;
    const resolves = Object.values(w.evidence).filter(e => e.revision === w.objectives.at(-1)!.revision && e.result !== "pass" && e.claims?.some(c => c.requirement === "objective" && c.version === r?.version)).map(e => e.id);
    return super.evidence(id, session, op, { ...input, claims: input.claims ?? (r ? [{ requirement: "objective", version: r.version, candidate: input.identity, purpose: r.purpose === "assessment" ? "assessment" : "behavior", ...(input.result === "pass" ? { resolves } : {}) }] : undefined) });
  }
}
