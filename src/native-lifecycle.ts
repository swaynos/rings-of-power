import { Cause, Effect, Option } from "effect";
import { randomUUID } from "node:crypto";
import { PermissionPolicy } from "@opencode/core/permission/policy";
import type { Store } from "./store.js";
import { envelopeContentHash, revision, type Dispatch, type Envelope, type Workflow } from "./schema.js";
import { stable } from "./engine.js";
import { assignmentReady } from "./decisions.js";

export const noPending = (w: Workflow) => !Object.values(w.humanInputs).some(i => i.state === "pending");
export const actorMode = (w: Workflow, id: string): "active" | "readonly" | "fenced" => {
  let actor = w.actors[id];
  if (!actor) return "fenced";
  let mode: "active" | "readonly" = "active";
  const seen = new Set<string>();
  while (actor) {
    if (seen.has(actor.id)) return "fenced"; seen.add(actor.id);
    if (actor.sessionID && w.cancellations[actor.sessionID]) return "fenced";
    if (Object.values(w.dispatches).some(d => d.actor === actor!.id && d.state === "uncertain")) return "fenced";
    if (actor.assignment) {
      const task = w.assignments[actor.assignment];
      if (!task || task.revision !== revision(w) || task.supersededBy || !assignmentReady(w, task) || ["stale", "blocked"].includes(task.state)) return "fenced";
      if (["reported", "accepted"].includes(task.state)) mode = "readonly";
    }
    actor = w.actors[actor.parent];
  }
  return mode;
};
export function authority(w: Workflow, id: string) {
  const actor = w.actors[id];
  const pendingInput = Object.values(w.humanInputs).some(i => i.state === "pending");
  const mode = w.state === "stopped" && id === "ash" ? "readonly" : w.state !== "active" || pendingInput && id !== "ash" ? "fenced" : actorMode(w, id);
  const chain: Array<{ actor: string; assignment?: string; state?: string; supersededBy?: string; cancellation?: string }> = [];
  let current = actor; const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id); chain.push({ actor: current.id, assignment: current.assignment, supersededBy: current.assignment ? w.assignments[current.assignment]?.supersededBy : undefined, state: current.assignment ? w.assignments[current.assignment]?.state : undefined, cancellation: current.sessionID ? w.cancellations[current.sessionID] : undefined });
    current = w.actors[current.parent];
  }
  const roleActions = actor?.role === "game-master" ? ["goal_requirement", "goal_candidate", "goal_recovery", "goal_wait", "plan", "assign", "accept_assignment", "rework", "supersede", "investigate", "decision_open", "decision_resolve", "decision_reopen", "disposition", "evidence", "message", "concern_response", "continue", "accept"]
    : actor?.role === "ash-nazg" ? ["message", "human_input", "concern_response", "rings_decision_ask", "continue"]
    : actor?.role === "owner" ? ["assign", "evidence", "result", "accept_assignment", "rework", "supersede", "message", "concern_response", "continue"]
    : ["worker", "wizard"].includes(actor?.role ?? "") ? ["evidence", "result", "message", "concern_response"] : ["evidence", "review_result", "message", "concern_response"];
  const actions = ["status", ...(w.state !== "active" ? id === "ash" ? ["human_input"] : [] : pendingInput ? id === "ash" ? ["human_input"] : [] : mode === "active" ? roleActions : mode === "readonly" ? ["message"] : [])];
  return { actor: id, mode, chain, actions, limits: "Rings eligibility only; native profile/session permissions remain binding.", next: w.state !== "active" ? `Workflow is ${w.state}; inspect without execution. Only explicit human /rings-resume can resume stopped work; closed acceptance remains immutable.` : pendingInput ? "Original Ash must classify pending original input; no new commitments yet." : mode === "active" ? "Use typed coordination within your role. A reported CHILD does not fence you. GM accepts/reworks/supersedes owned reports; do not ask Ash to restore authority." : mode === "readonly" ? "Reported/accepted own or ANCESTOR assignment restricts artifacts; ask its owner for rework if needed." : "Inspect the identified assignment, decision dependency, cancellation or uncertain admission; use its supported reconciliation, never replay." };
}
export const authorizedActor = (w: Workflow, id: string) => actorMode(w, id) === "active";
export const readOnlyTool = (name: string) => ["read", "grep", "glob", "rings_control"].includes(name);
export const readOnlyPermission = (action: string) => ["read", "grep", "glob"].includes(action);
export const currentDispatch = (w: Workflow, d: Dispatch) => w.state === "active" && noPending(w) && authorizedActor(w, d.actor) && d.generation === w.generation && d.revision === revision(w) && d.state === "starting";
export const admissionKey = (id: string) => `native-admission:${id}`;
/** Settlement acknowledges completed native admission; it grants no new writing
 * authority. A child may already have reported and become read-only by return. */
export const confirmedAdmission = (w: Workflow, d: Dispatch, parentSessionID: string) => {
  const actor = w.actors[d.actor]; const intent = w.background[admissionKey(d.id)];
  return w.state === "active" && noPending(w) && d.state === "starting"
    && d.generation === w.generation && d.revision === revision(w)
    && !!d.sessionID && actor?.sessionID === d.sessionID && !!d.observedSessions?.includes(d.sessionID)
    && w.actors[d.parent]?.sessionID === parentSessionID
    && intent?.sessionID === parentSessionID && (intent.kind === "native-admission" || intent.kind.startsWith("native-admission:"))
    && actorMode(w, d.actor) !== "fenced";
};
export const busy = (s: { time: { busy?: unknown; idle?: unknown } }, millis: (t: any) => number) => !!s.time.busy && (!s.time.idle || millis(s.time.busy) > millis(s.time.idle));

/** A completed native coordinator join, not active-list absence or an interrupt
 * acknowledgement, can disprove a stale busy projection. Callers must additionally
 * fence workflow sequence/admissions and pending/background/cancellation records.
 * A new busy epoch or an uncompleted bounded join never grants authority. */
export function nativeIdleProof<S extends { time: { busy?: unknown; idle?: unknown } }, E1, R1, E2, R2>(
  inspect: () => Effect.Effect<S, E1, R1>, join: () => Effect.Effect<unknown, E2, R2>, millis: (t: any) => number,
) {
  return Effect.gen(function* () {
    const before = yield* inspect();
    if (!busy(before, millis)) return true;
    const epoch = before.time.busy === undefined ? undefined : millis(before.time.busy);
    if (Option.isNone(yield* join().pipe(Effect.timeoutOption("50 millis")))) return false;
    const after = yield* inspect();
    return !busy(after, millis) || epoch !== undefined && after.time.busy !== undefined && millis(after.time.busy) === epoch;
  });
}

/** Never reentrant. The lease belongs to this invocation, not the plugin instance.
 * Used only around admission/inspection, never around model execution or progress. */
export class Admissions {
  private readonly local = new Set<string>();
  constructor(private readonly store: Store) {}
  run<A, E, R>(id: string, work: (owned: () => boolean) => Effect.Effect<A, E, R>): Effect.Effect<A | undefined, E | unknown, R> {
    return Effect.suspend(() => {
      if (this.local.has(id)) return Effect.succeed(undefined);
      const token = randomUUID(); const duration = 30000;
      if (!this.store.acquire(id, token, Date.now(), duration)) return Effect.succeed(undefined);
      this.local.add(id);
      let healthy = true;
      const owned = () => healthy && this.store.owns(id, token, Date.now());
      const store = this.store;
      const renew = Effect.gen(function* () {
        for (;;) {
          yield* Effect.sleep("5 seconds");
          healthy = store.renew(id, token, Date.now(), duration);
          if (!healthy) return;
        }
      });
      return Effect.scoped(Effect.gen(function* () {
        yield* renew.pipe(Effect.forkScoped);
        return yield* work(owned);
      })).pipe(Effect.ensuring(Effect.sync(() => { this.local.delete(id); this.store.release(id, token); })));
    });
  }
}

/** Persist before bind/interrupt, including unexpected second sessions. */
export function observe(store: Store, id: string, dispatchID: string, sid: string): boolean {
  let allowed = false;
  store.change(id, `native-observed:${dispatchID}:${sid}:${randomUUID()}`, w => {
    if (!w) throw new Error("Workflow missing");
    const d = w.dispatches[dispatchID]; if (!d) throw new Error("Dispatch missing");
    d.observedSessions = [...new Set([...(d.observedSessions ?? []), sid])];
    const actor = w.actors[d.actor]!;
    allowed = currentDispatch(w, d) && (!actor.sessionID || actor.sessionID === sid) && !w.cancellations[sid];
    const task = actor.assignment ? w.assignments[actor.assignment] : undefined;
    if (actor.assignment && (!task || !["pending", "running"].includes(task.state))) allowed = false;
    if (allowed) {
      actor.sessionID = sid; d.sessionID = sid;
      if (task) { task.state = "running"; task.changedAtSequence = w.sequence + 1; }
    } else w.cancellations[sid] = `pending:${randomUUID()}`;
    return w;
  });
  return allowed;
}

export function invalidateObserved(store: Store, id: string, dispatchID: string): void {
  store.change(id, `native-crossing:${dispatchID}:${randomUUID()}`, w => {
    if (!w) throw new Error("Workflow missing");
    const d = w.dispatches[dispatchID]!;
    const affected = new Set([d.actor]);
    for (let size = -1; size !== affected.size;) { size = affected.size; for (const actor of Object.values(w.actors)) if (affected.has(actor.parent)) affected.add(actor.id); }
    const known = [...Object.values(w.actors).filter(a => affected.has(a.id)).flatMap(a => a.sessionID ? [a.sessionID] : []),
      ...Object.values(w.dispatches).filter(other => affected.has(other.actor)).flatMap(other => [...(other.observedSessions ?? []), ...(other.sessionID ? [other.sessionID] : [])])];
    for (const sid of new Set(known)) w.cancellations[sid] = `pending:${randomUUID()}`;
    return w;
  });
}

/** A terminal native parent tool receipt is positive evidence that the
 * originating call no longer has a continuation that could admit the child.
 * Native idle alone, a missing tool, or an expired lease is not that evidence. */
export function terminalParentReceipt(history: readonly SessionMessageLike[], child: string, marker: string, origin?: string): boolean {
  if (history.some(m => m.type === "assistant" && m.content?.some(p => p.type === "tool" && !["completed", "error"].includes(p.state?.status ?? "")))) return false;
  return history.some(m => m.type === "assistant" && (!origin || m.id === origin) && m.content?.some(p => p.type === "tool"
    && p.state?.status === "completed" && JSON.stringify(p.state.content ?? []).includes(child)
    && (!!origin || JSON.stringify(p.state.content ?? []).includes(marker) || Array.isArray(p.state.metadata?.toolCalls) && p.state.metadata.toolCalls.some((call: unknown) => {
      const c = call as { tool?: string; status?: string };
      return c.status === "completed" && typeof c.tool === "string" && c.tool.startsWith("rings.") && !["rings.status", "rings.evidence"].includes(c.tool);
    }))));
}
type SessionMessageLike = { id?: string; type: string; content?: readonly { type: string; state?: { status: string; content?: unknown; metadata?: { toolCalls?: unknown } } }[] };

export const nativeEnvelopeText = (m: Envelope) => `[Rings internal message ${m.id}]\nFrom: ${m.from}\nTo: ${m.to}\nObjective revision: ${m.revision}\nType: ${m.kind}\n${m.text}`;
export function positiveEnvelopeReceipt(history: readonly { id: string; type: string; text?: string }[], m: Envelope): boolean {
  return history.some(receipt => receipt.type === "synthetic" && receipt.id === m.nativeID && receipt.text === nativeEnvelopeText(m));
}

export function queueNativeNotice(w: Workflow, to: string, kind: string, text: string, key: string): void {
  const mid = `message-${stable("native-notice", key, to)}`;
  const message: Omit<Envelope, "contentHash"> = { id: mid, nativeID: `msg_${stable(w.id, mid)}`, from: "engine", to, kind, text, revision: revision(w), generation: w.generation, state: "pending" };
  w.messages[mid] ??= { ...message, contentHash: envelopeContentHash(message) };
}

/** Native admission returns before execution ends. Surface terminal failures and
 * missing assigned reports without inventing a second native creation attempt. */
export function nativeOutcome(store: Store, id: string, sid: string, eventID: string, outcome: "failed" | "succeeded", error = ""): void {
  store.change(id, `native-outcome:${eventID}`, w => {
    if (!w) throw new Error("Workflow missing");
    const actor = Object.values(w.actors).find(a => a.sessionID === sid);
    if (!actor || w.state !== "active" || w.cancellations[sid]) return w;
    const task = actor.assignment ? w.assignments[actor.assignment] : undefined;
    if (task && (task.revision !== revision(w) || !["pending", "running"].includes(task.state))) return w;
    if (outcome === "succeeded") {
      if (!task || !["worker", "wizard", "owner"].includes(actor.role)) return w;
      const waitingChildren = Object.values(w.assignments).some(t => t.owner === actor.id && ["pending", "running", "reported"].includes(t.state));
      const background = Object.entries(w.background).some(([key, b]) => key !== `execution:${sid}` && b.sessionID === sid);
      const communication = Object.values(w.messages).some(m => (m.to === actor.id || m.from === actor.id) && ["pending", "sending"].includes(m.state));
      if (waitingChildren || background || communication) return w;
    }
    const pendingReviews = Object.values(w.reviews).filter(r => r.perspective === actor.id && r.revision === revision(w) && r.state === "pending");
    const pendingConcerns = Object.values(w.concerns).filter(c => c.author === actor.id && c.revision === revision(w) && c.disposition !== "unresolved" && !c.acknowledged);
    if (!task && actor.role !== "game-master" && !pendingReviews.length && !pendingConcerns.length) return w;
    const reason = outcome === "failed" ? `Native execution failed after admission: ${error || "provider/runtime failure"}` : "Native actor became idle without rings.result; its assigned outcome is not complete.";
    if (task) { task.state = "blocked"; task.changedAtSequence = w.sequence + 1; }
    if (outcome === "failed") for (const r of pendingReviews) { r.state = "unavailable"; r.missingReason = `native-execution-failed: ${error || "provider/runtime failure"}`; }
    if (outcome === "failed") for (const c of pendingConcerns) { c.missingReason = `native-execution-failed: ${error || "provider/runtime failure"}`; delete c.notificationDue; delete c.responseDue; }
    for (const d of Object.values(w.dispatches)) if (d.actor === actor.id && d.sessionID === sid && d.revision === revision(w)) d.error = reason;
    queueNativeNotice(w, actor.parent || "ash", outcome === "failed" ? "native-execution-failure" : "native-result-missing", `${actor.id}: ${reason}\nInspect the existing native session and use supported rework/continuation. Do not replay native creation or treat this as agreement.`, `native-outcome:${eventID}:${actor.id}`);
    return w;
  });
}

export const definiteNativeRefusal = (error: unknown) => {
  // These exact installed 2.4.5 executor errors occur before session creation.
  const message = typeof error === "object" && error !== null && "message" in error ? String(error.message) : "";
  const tag = typeof error === "object" && error !== null && "_tag" in error ? error._tag : "";
  const nested = typeof error === "object" && error !== null && "error" in error ? error.error : undefined;
  const permissionTag = typeof nested === "object" && nested !== null && "_tag" in nested ? nested._tag : "";
  return tag === "Permission.DeclinedError"
    || tag === "Tool.Error" && (/^Subagent depth limit reached \(/.test(message)
      || /^Subagent denied: /.test(message) && ["Permission.BlockedError", "Permission.CorrectedError"].includes(String(permissionTag)));
};

type Rule = { action: string; resource: string; effect: "allow" | "ask" | "deny" };
/** Intersect already ordered native policies without flattening their exceptions.
 * Native matching, path case semantics, and deny > ask > allow remain native. */
export function intersectNativePolicies(initial: Rule["effect"], action: string, resources: readonly string[], policies: Rule[][]): Rule["effect"] {
  let result = initial;
  for (const rules of policies) {
    // A boundary with no matching rule is UNSET/identity. Native's fallback
    // `ask` belongs to its final admission decision, not every cap source.
    const effect = PermissionPolicy.evaluateAll(PermissionPolicy.fromRules([{ action: "*", resource: "*", effect: "allow" }, ...rules]), action, resources);
    if (effect === "deny") return "deny";
    if (effect === "ask" && result === "allow") result = "ask";
  }
  return result;
}

/** A workflow failure must not terminate subsequent recovery iterations.
 * Interruption is shutdown, never a recoverable error. */
export const recoverIteration = <A, E, R>(effect: Effect.Effect<A, E, R>, report: (error: string) => Effect.Effect<void>) =>
  effect.pipe(Effect.catchCause(cause => Cause.hasInterrupts(cause) ? Effect.interrupt : report(String(Cause.squash(cause)))));
