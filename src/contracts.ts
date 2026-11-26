import { Schema } from "effect";

export const Text = Schema.String.check(Schema.isPattern(/\S/));
export const Delegation = Schema.Struct({
  task: Text,
  files: Schema.optionalKey(Schema.Array(Schema.String)),
  references: Schema.optionalKey(Schema.Array(Schema.String)),
  checks: Schema.optionalKey(Schema.Array(Schema.String)),
  agent: Schema.optionalKey(Text),
  sessionID: Schema.optionalKey(Text),
});
export const Assignment = Schema.Struct({
  owner: Schema.String,
  task: Delegation,
});
export type Assignment = typeof Assignment.Type;
export const assignment = Schema.decodeUnknownOption(Assignment);
export const validateDelegation = (value: typeof Delegation.Type) => {
  if (!value.task.trim()) throw new Error("An assignment needs an objective");
};
export const primaryAgent = "ash-nazg";
export const roleAgents = [
  "rings-worker",
  "rings-owner",
  "rings-nenya",
  "rings-vilya",
  "rings-narya",
  "rings-wizard",
] as const;
export const ringsAgents: readonly string[] = [primaryAgent, ...roleAgents];
