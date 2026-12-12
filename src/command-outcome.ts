import { randomUUID } from "node:crypto";
import { Cause, Clock, Effect, Exit, Semaphore } from "effect";
import type { Session } from "@opencode/schema/session";
import type { Plugin } from "@opencode/plugin/effect";

export type CommandOutcome = { id: string; sessionID: string; command: string; state: "running" | "succeeded" | "refused" | "unknown";
  text: string; updatedAt: string };
type Sessions = Pick<Plugin.Context["session"], "get" | "update">;
type Editor = Parameters<Parameters<Plugin.Context["command"]["transform"]>[0]>[0];
type Definition = Parameters<Editor["add"]>[0];
const inFlight = new Set<string>();
const metadataLocks = new Map<string, Semaphore.Semaphore>();
export function outcomeEditor(sessions: Sessions, editor: Editor) {
  return { add: (command: Omit<Definition, "execute"> & {
    execute: (input: Parameters<Definition["execute"]>[0]) => Effect.Effect<string | void, unknown>;
  }) => editor.add({ ...command, execute: input => commandOutcome(sessions, input.sessionID, command.name, Effect.suspend(() => command.execute(input))) }) };
}

/** Reusable command-result channel, independent of a plugin's store, context
 * hooks and inbox draining. Bounded latest receipts per registered command.
 * Query it after a lost response; never automatically replay the command.
 * Unknown includes defects/interruption and is NOT a retry authorization. */
export function commandOutcome<R>(sessions: Sessions, sessionID: Session.ID, command: string, work: Effect.Effect<string | void, unknown, R>) {
  return Effect.suspend(() => {
    const key = `${sessionID}:${command}`;
    if (inFlight.has(key)) return Effect.fail(new Error(`Command ${command} is still running; inspect its receipt without replaying.`));
    inFlight.add(key);
    const lock = metadataLocks.get(sessionID) ?? Semaphore.makeUnsafe(1);
    metadataLocks.set(sessionID, lock);
    return Effect.uninterruptibleMask(restore => Effect.gen(function* () {
      const id = randomUUID();
      const record = Effect.fnUntraced(function* (state: CommandOutcome["state"], text: string, first = false) {
        const session = yield* sessions.get({ sessionID });
        const outcomes = (session.metadata?.commandOutcomes ?? {}) as Record<string, CommandOutcome>;
        const prior = outcomes[command];
        if (first && prior?.state === "running" && prior.sessionID === sessionID) return yield* Effect.fail(new Error(`Command ${prior.command} (${prior.id}, owning session ${prior.sessionID}) has an unresolved outcome. Inspect it before another command; never automatically replay.`));
        if (!first && prior?.id !== id) return yield* Effect.fail(new Error("Command receipt identity changed; inspect the outcome before retrying"));
        if (first && !Object.hasOwn(outcomes, command) && Object.keys(outcomes).length >= 32)
          return yield* Effect.fail(new Error("Command receipt inventory is full. Inspect retained outcomes; no operation was started."));
        const outcome: CommandOutcome = { id, sessionID, command, state, text: text.length > 3500 ? text.slice(0, 3400) + "\n[Truncated; use independent inspection for the full diagnostic.]" : text, updatedAt: new Date(yield* Clock.currentTimeMillis).toISOString() };
        yield* sessions.update({ sessionID, metadata: { ...session.metadata,
          commandOutcome: outcome, commandOutcomes: { ...outcomes, [command]: outcome } } });
      });
      yield* lock.withPermits(1)(record("running", "Command admitted; completion is not yet confirmed. Do not replay.", true));
      const result = yield* restore(work).pipe(Effect.exit);
      if (Exit.isSuccess(result)) {
        yield* lock.withPermits(1)(record("succeeded", result.value ?? `${command} completed. Inspect lifecycle and operation fences separately; no additional action is implied.`));
      } else {
        const expected = !Cause.hasDies(result.cause) && !Cause.hasInterrupts(result.cause);
        yield* lock.withPermits(1)(record(expected ? "refused" : "unknown", expected ? String(Cause.squash(result.cause)) :
          "Command completion is unconfirmed. Inspect native diagnostics and this receipt ID. Do not replay or infer cancellation."));
        return yield* Effect.failCause(result.cause);
      }
    })).pipe(Effect.ensuring(Effect.sync(() => {
      inFlight.delete(key);
      if (![...inFlight].some(k => k.startsWith(`${sessionID}:`))) metadataLocks.delete(sessionID);
    })));
  });
}
