import { Cause, Effect } from "effect";
import { Tool, type Plugin } from "@opencode/plugin/effect";

// Do not turn a native permission rejection or Stop into a successful tool reply.
export const asToolError = <A, R>(effect: Effect.Effect<A, unknown, R>) => effect.pipe(
  Effect.catchCause((cause) => {
    if (Cause.hasInterrupts(cause)) return Effect.interrupt;
    const error = Cause.squash(cause);
    // Native control-flow signals may be defects, not typed failures. Do not
    // reinterpret host-defined tagged errors (including a plain approval decline).
    if (Cause.hasDies(cause) && !(error instanceof Tool.Error)
      && !(error instanceof Error && !("_tag" in error))) return Effect.die(error);
    return Effect.fail(error instanceof Tool.Error ? error : new Tool.Error({ message: String(error) }));
  }),
);

export const output = (value: unknown) => ({ content: JSON.stringify(value) });

export const authorize = (ctx: Plugin.Context, context: Tool.Context, action: string, resources: readonly string[]) =>
  ctx.permission.assert({
    sessionID: context.sessionID, agent: context.agent, action, resources: [...resources],
    save: [...resources],
    source: { type: "tool", messageID: context.messageID, id: context.id },
  });

// A tool owns its synchronous subordinate run. No completion notice may wake a stopped caller.
export const runSession = (ctx: Plugin.Context, sessionID: Parameters<typeof ctx.session.wait>[0]["sessionID"],
  text: string, context: Tool.Context) => {
  const run = ctx.session.prompt({ sessionID, text }).pipe(
    Effect.andThen(ctx.session.wait({ sessionID })),
    Effect.timeout("10 minutes"),
  );
  return (context.cancel
    ? Effect.raceFirst(run, context.cancel.pipe(Effect.andThen(Effect.interrupt)))
    : run).pipe(
    Effect.onExit((exit) => exit._tag === "Failure"
      ? ctx.session.interrupt({ sessionID, resume: false }).pipe(
        Effect.catchCause((cause) => Effect.logWarning("Session stop is unconfirmed; inspect before retrying", {
          sessionID, cause: String(cause),
        })),
      ) : Effect.void),
  );
};
