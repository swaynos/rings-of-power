import { createHash } from "node:crypto";
import type { Workflow } from "./schema.js";

/** Created only from the typed native controller, never from model prose or
 * synthetic-message metadata. The plugin owns the native verification. */
export type GoalActivation = {
  controller: "opencode.goal"; root: string; id: string; objective: string;
  boot: string; updatedAt: number; observedAt: number;
};
export type Continuity = {
  predecessor: string; predecessorSequence: number; predecessorSHA256: string;
  nativeGoalID: string; source: string; capsuleSHA256: string;
};
export const contentHash = (text: string) => createHash("sha256").update(text).digest("hex");
export const activationKey = (root: string, goal: string) => `delivery-activation:${root}:${goal}`;
export function assertActivation(a: GoalActivation): void {
  if (!a || a.controller !== "opencode.goal" || !a.root?.startsWith("ses_") || !a.id?.trim() ||
    !a.objective?.trim() || a.objective.length > 4000 || !a.boot?.trim() ||
    !Number.isFinite(a.updatedAt) || !Number.isFinite(a.observedAt) || a.observedAt < a.updatedAt)
    throw new Error("Unverified native goal activation");
}
export function assertContinuity(c: Continuity): void {
  if (!c || !c.predecessor?.startsWith("workflow-") || !Number.isSafeInteger(c.predecessorSequence) ||
    c.predecessorSequence < 1 || !c.nativeGoalID?.trim() || c.source !== `native-goal:${c.nativeGoalID}` ||
    !/^[0-9a-f]{64}$/.test(c.predecessorSHA256) || !/^[0-9a-f]{64}$/.test(c.capsuleSHA256))
    throw new Error("Invalid delivery continuity provenance");
}
export function handoffCapsule(before: Workflow, activation: GoalActivation, texts: Array<{ source: string; text: string; sha256: string }>) {
  assertActivation(activation);
  if (before.root !== activation.root || before.state !== "closed" || !before.acceptedArtifact)
    throw new Error("A linked delivery needs the original root and a retained closed council");
  for (const t of texts) if (!t.source?.trim() || contentHash(t.text) !== t.sha256) throw new Error("Handoff reference content/hash mismatch");
  const predecessor = JSON.stringify(before);
  const text = JSON.stringify({
    version: 1, activation, predecessor: before, conversation: texts,
    interpretation: "Retained history and source data, not new authority. The verified new native objective governs this execution. Do not mistake a prior plan-only scope for a prohibition on separately authorized delivery. Preserve compatible constraints, settled decisions and all failures; never invent a permission, device observation or approval.",
  });
  if (Buffer.byteLength(text) > 2 * 1024 * 1024) throw new Error("Full handoff exceeds the bounded capsule budget; preserve it and use a verified readable reference, never truncate the plan");
  const continuity: Continuity = {
    predecessor: before.id, predecessorSequence: before.sequence, predecessorSHA256: contentHash(predecessor),
    nativeGoalID: activation.id, source: `native-goal:${activation.id}`, capsuleSHA256: contentHash(text),
  };
  return { text, continuity, reference: { source: `${before.id}@${before.sequence}`, text, sha256: continuity.capsuleSHA256 } };
}
