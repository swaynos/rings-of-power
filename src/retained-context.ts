import type { SessionMessage } from "@opencode/schema/session-message";
import { contentHash } from "./continuity.js";

export type TextReference = { source: string; text: string; sha256: string };
export type RetainedContext = { version: 1; root: string; directory: string; references: TextReference[] };
export const retainedContextKey = (root: string) => `retained-plan-context:${root}`;
export const retainedContextLimits = { bytes: 2 * 1024 * 1024, references: 4096 } as const;

/** Native message text is retained as source data, never as user activation,
 * permission, a settled decision, product observation or approval. */
export function messageReferences(messages: readonly SessionMessage.Info[]): TextReference[] {
  return messages.flatMap(m => {
    if (m.type === "user" || m.type === "synthetic") return m.text ? [{ source: `native-message:${m.id}`, text: m.text, sha256: contentHash(m.text) }] : [];
    return m.type === "assistant" ? m.content.flatMap((p, i) => p.type === "text" && p.text
      ? [{ source: `native-message:${m.id}:text:${i}`, text: p.text, sha256: contentHash(p.text) }] : []) : [];
  });
}
export function retainContext(prior: unknown, root: string, directory: string, current: TextReference[]): RetainedContext {
  if (!root.startsWith("ses_") || !directory.startsWith("/")) throw new Error("Retained context requires its exact native original root and absolute location");
  let references: TextReference[] = [];
  if (prior !== undefined) {
    if (typeof prior !== "object" || prior === null) throw new Error("Invalid retained native plan context");
    const p = prior as Partial<RetainedContext>;
    if (p.version !== 1 || p.root !== root || p.directory !== directory || !Array.isArray(p.references)) throw new Error("Retained native plan root/location or version mismatch; preserve and inspect the source");
    references = p.references;
  }
  if (references.length + current.length > retainedContextLimits.references * 2) throw new Error("Retained native context exceeds its bounded reference admission; never truncate a plan");
  const merged = new Map<string, TextReference>();
  for (const r of [...references, ...current]) {
    if (!r || typeof r.source !== "string" || !r.source.trim() || typeof r.text !== "string" ||
      typeof r.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(r.sha256) || contentHash(r.text) !== r.sha256)
      throw new Error("Retained native plan reference failed content/hash validation");
    merged.set(`${r.source}\0${r.sha256}`, { source: r.source, text: r.text, sha256: r.sha256 });
  }
  const result: RetainedContext = { version: 1, root, directory, references: [...merged.values()] };
  if (result.references.length > retainedContextLimits.references || Buffer.byteLength(JSON.stringify(result)) > retainedContextLimits.bytes)
    throw new Error("Retained native context exceeds its bounded storage; preserve the original archive and use a verified readable reference, never truncate the plan");
  return result;
}
