import { Effect, Schema, Semaphore } from "effect";
import type { Plugin } from "@opencode/plugin/effect";
import { Session } from "@opencode/schema/session";
import { assignment, Text } from "./contracts.js";
import { asToolError, output } from "./runtime.js";

export const Goal = Schema.Struct({
  revision: Schema.Number,
  goal: Schema.String,
  plan: Schema.String,
  notes: Schema.Array(Schema.Unknown),
});
export type Goal = typeof Goal.Type;

export const setupCoordination = (ctx: Plugin.Context) => Effect.gen(function*() {
  const gate = yield* Semaphore.make(1);
  const key = (id: string) => `goals/${encodeURIComponent(ctx.location.directory)}/${id}`;
  const load = (id: string) => Effect.gen(function*() {
    const value = yield* ctx.storage.get(key(id));
    return value ? yield* Schema.decodeUnknownEffect(Goal)(value) : undefined;
  });
  const root = (id: string) => Effect.gen(function*() {
    const visited = new Set<string>();
    let current = id;
    while (!visited.has(current)) {
      visited.add(current);
      const session = yield* ctx.session.get({ sessionID: Session.ID.make(current) });
      const value = assignment(session.metadata?.ringsAssignment);
      if (value._tag === "None") return current;
      current = value.value.owner;
    }
    return id;
  });
  const revise = (id: string, change: (state: Goal) => Goal) => Effect.gen(function*() {
    const before = yield* load(id);
    const state = change(before ?? { revision: 0, goal: "", plan: "", notes: [] });
    const next = { ...state, revision: state.revision + 1 };
    yield* ctx.storage.set(key(id), JSON.parse(JSON.stringify(next)));
    yield* ctx.session.instructions.entry.put({
      sessionID: Session.ID.make(id),
      key: "rings-goal",
      value: JSON.stringify(next),
    });
    return next;
  }).pipe(gate.withPermit);

  yield* ctx.command.transform((editor) => {
    editor.add({
      name: "rings-goal",
      description: "Set or revise the working objective in plain text and continue in this session.",
      execute: ({ sessionID, prompt, delivery }) => asToolError(Effect.gen(function*() {
        const goal = prompt.text.trim();
        if (!goal) throw new Error("Supply an objective");
        yield* revise(sessionID, (state) => ({ ...state, goal }));
        yield* ctx.session.prompt({ sessionID, ...prompt, text: goal, delivery });
      })),
    });
  });

  yield* ctx.tool.transform((editor) => {
    editor.add({
      name: "plan",
      description: "Read or update the shared working goal, plan, and advisory notes.",
      options: { namespace: "rings", codemode: true, pinned: true },
      input: Schema.Struct({
        goal: Schema.optionalKey(Text),
        plan: Schema.optionalKey(Schema.String),
        note: Schema.optionalKey(Text),
      }),
      execute: (input, context) => asToolError(Effect.gen(function*() {
        const id = yield* root(context.sessionID);
        if (input.goal === undefined && input.plan === undefined && input.note === undefined) {
          return output((yield* load(id)) ?? null);
        }
        return output(yield* revise(id, (state) => ({
          ...state,
          ...(input.goal !== undefined ? { goal: input.goal } : {}),
          ...(input.plan !== undefined ? { plan: input.plan } : {}),
          ...(input.note !== undefined ? {
            notes: [...state.notes, { note: input.note, sessionID: context.sessionID, agent: context.agent }],
          } : {}),
        })));
      })),
    });
  });

  return { load };
});
