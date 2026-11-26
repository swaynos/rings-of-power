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
