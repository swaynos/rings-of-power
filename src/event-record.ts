import { createHash } from "node:crypto";

type ObjectValue = Record<string, unknown>;
type Change = { path: string[]; value?: unknown; remove?: true };
const object = (v: unknown): v is ObjectValue => typeof v === "object" && v !== null && !Array.isArray(v);
const hash = (body: string) => createHash("sha256").update(JSON.stringify(JSON.parse(body), (_key, value: unknown) =>
  object(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value)).digest("hex");

/** Lossless changed-field records. No history deletion, receipt pruning or
 * checkpoint substitution. Public history readers still return full states. */
export function encodeEvent(previous: string | undefined, body: string, baseSequence: number): string {
  if (!previous) return body;
  const changes: Change[] = [];
  const diff = (before: unknown, after: unknown, path: string[]) => {
    if (object(before) && object(after)) {
      for (const key of Object.keys(before)) if (!Object.hasOwn(after, key)) changes.push({ path: [...path, key], remove: true });
      for (const key of Object.keys(after)) {
        if (!Object.hasOwn(before, key)) changes.push({ path: [...path, key], value: after[key] });
        else diff(before[key], after[key], [...path, key]);
      }
    } else if (JSON.stringify(before) !== JSON.stringify(after)) changes.push({ path, value: after });
  };
  diff(JSON.parse(previous), JSON.parse(body), []);
  const delta = JSON.stringify({ encoding: "rings-delta-v1", baseSequence, baseHash: hash(previous), changes });
  return Buffer.byteLength(delta) < Buffer.byteLength(body) ? delta : body;
}

export function decodeEvent(previous: string | undefined, record: string, sequence: number): string {
  const parsed: unknown = JSON.parse(record);
  if (!object(parsed) || !Object.hasOwn(parsed, "encoding")) return record;
  if (parsed.encoding !== "rings-delta-v1" || !previous || parsed.baseSequence !== sequence - 1
    || parsed.baseHash !== hash(previous) || !Array.isArray(parsed.changes)) throw new Error("Invalid event delta base or encoding; history proof is incomplete");
  const state: unknown = JSON.parse(previous);
  for (const change of parsed.changes as unknown[]) {
    if (!object(change) || !Array.isArray(change.path) || !change.path.length
      || !change.path.every(p => typeof p === "string")
      || (change.remove === true ? Object.hasOwn(change, "value") : !Object.hasOwn(change, "value") || Object.hasOwn(change, "remove")))
      throw new Error("Invalid event delta change");
    let target = state;
    const path = change.path as string[];
    for (const key of path.slice(0, -1)) {
      if (!object(target) || !Object.hasOwn(target, key)) throw new Error("Missing event delta parent");
      target = target[key];
    }
    if (!object(target)) throw new Error("Invalid event delta parent");
    const key = path.at(-1)!;
    if (change.remove === true) {
      if (!Object.hasOwn(target, key)) throw new Error("Missing event delta deletion");
      delete target[key];
    } else Object.defineProperty(target, key, { value: change.value, enumerable: true, writable: true, configurable: true });
  }
  return JSON.stringify(state);
}
