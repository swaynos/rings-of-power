import { Schema } from "effect";
import { validPath } from "./workspace.js";

export const Text = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(16000), Schema.isPattern(/\S/));
export const Paths = Schema.Array(Text).check(Schema.isMaxLength(50));
export const Delegation = Schema.Struct({
  task: Text,
  files: Paths.check(Schema.isMinLength(1)),
  references: Schema.optionalKey(Paths),
  checks: Schema.Array(Text).check(Schema.isMinLength(1), Schema.isMaxLength(20)),
});
export const Worker = Schema.Struct({
  owner: Schema.String,
  task: Delegation,
  goalID: Schema.optionalKey(Schema.String),
});

export function validateDelegation(value: typeof Delegation.Type) {
  const paths = [...value.files, ...value.references ?? []];
  for (const path of paths) validPath(path);
  if (new Set(paths).size !== paths.length) throw new Error("Duplicate file path");
  if (!value.task.trim() || value.checks.some((check) => !check.trim())) throw new Error("Empty task or check");
}
