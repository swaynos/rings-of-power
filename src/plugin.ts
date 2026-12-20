import { isDeepStrictEqual } from "node:util";
import { goalSummary } from "./goals.js";
import { Cause, Clock, DateTime, Effect, Option, Result, Schema, Stream } from "effect";
import { Agent, Plugin, Tool } from "@opencode/plugin/effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { Goal as NativeGoal } from "@opencode/schema/goal";
import { messageReferences, retainContext, retainedContextKey } from "./retained-context.js";
import { activationKey, assertActivation, type GoalActivation } from "./continuity.js";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Engine, stable } from "./engine.js";
import { boundedStatus } from "./status.js";
import { answerReceipt, assertArtifactWrite, decisionVersion, openDecision, questionInput, receiptFromNativePart, settleQuestion, decisionSummary, questionFailureStatus, type DecisionInput, type HumanAnswer } from "./decisions.js";
import { Store, StorageBlockedError, storeOpenDiagnostic } from "./store.js";
import type { StoragePolicy } from "./storage-budget.js";
import { toolInput } from "./tool-schema.js";
import { RELEASE, SCHEMA, revision, type Dispatch, type Workflow } from "./schema.js";
import { primaryAgent, roleAgents, roleAgent, names, descriptions, instructions } from "./roles.js";
import { council, coordinationDigest } from "./view.js";
import { Council } from "./rpc.js";
import { outcomeEditor } from "./command-outcome.js";
import { reduceHumanNative, resetStatusScope, statusEligible, stopBoundaryText } from "./human-status.js";
import { Admissions, actorMode, authority, admissionKey, authorizedActor, busy, nativeIdleProof, confirmedAdmission, currentDispatch, definiteNativeRefusal, intersectNativePolicies, invalidateObserved, nativeEnvelopeText, nativeOutcome, noPending, observe, positiveEnvelopeReceipt, queueNativeNotice, readOnlyPermission, readOnlyTool, recoverIteration, terminalParentReceipt } from "./native-lifecycle.js";
export { primaryAgent, roleAgents, ringsAgents } from "./roles.js";
export const compatibility = { minimum: "2.6.5", tested: "2.4.5", reliabilityTested: "2.6.5", previousReliabilityTested: "2.4.3", effect: "4.1.0" } as const;
export const nativeValidation = (version: string): { note: string; issue?: string } => {
  if (version === compatibility.reliabilityTested) return {
    note: `Local reliability checks passed on OpenCode ${version}: native SDK regressions, actual Bun storage/input receipts, terminal Stop, and watcher-only replacement. Prior full native contract: ${compatibility.tested}. These checks do not establish paid-model release acceptance.`,
  };
  if (version === compatibility.previousReliabilityTested) return { note: `Historical local reliability checks passed on OpenCode ${version} for the earlier release; current minimum: ${compatibility.minimum}. These checks do not establish current paid-model release acceptance.` };
  if (version === compatibility.tested) return { note: `Prior full native contract verified on OpenCode ${version}; this is not current paid-model release acceptance.` };
  return { note: `No recorded native validation for OpenCode ${version}.`, issue: `OpenCode ${version} has no recorded native validation. Local reliability target: ${compatibility.reliabilityTested}; prior full native contract: ${compatibility.tested}.` };
};
export const isSupportedOpenCodeVersion = (version: string) => {
  const match = /^v?2\.(\d+)\.(\d+)(?:\+[^ ]+)?$/.exec(version);
  return !!match && (Number(match[1]) > 6 || Number(match[1]) === 6 && Number(match[2]) >= 5);
};
export const asToolError = <A, R>(effect: Effect.Effect<A, unknown, R>) => effect.pipe(Effect.catchCause(cause => {
  if (Cause.hasInterrupts(cause)) return Effect.interrupt;
  const error = Cause.squash(cause);
  if (Cause.hasDies(cause) && !(error instanceof Error) && !(error instanceof Tool.Error)) return Effect.die(error);
  return Effect.fail(error instanceof Tool.Error ? error : new Tool.Error({ message: String(error) }));
}));
const text = Schema.String.check(Schema.isPattern(/\S/));
const strings = Schema.Array(Schema.String);
const decisionRef = Schema.Struct({ decision: text, version: Schema.Number });
const decisionRefsInput = Schema.optionalKey(Schema.Array(decisionRef));
const goalClaimInput = Schema.Struct({ requirement: text, version: Schema.Number, candidate: text, purpose: Schema.Literals(["behavior", "assessment", "report"]), resolves: Schema.optionalKey(strings) });
const goalClaimsInput = Schema.optionalKey(Schema.Array(goalClaimInput));
const requirementInput = Schema.Struct({ key: text, text, criterion: text, purpose: Schema.Literals(["behavior", "assessment", "approval"]), required: Schema.Boolean, dependencies: strings, approval: Schema.optionalKey(decisionRef) });
const decisionInput = Schema.Struct({ key: text, question: text, owner: Schema.Literals(["gm", "wizard", "human"]), reason: text, paths: strings, options: Schema.Array(Schema.Struct({ label: text, description: text })) });
function openImportedDecision(w: Workflow, input: DecisionInput, receipt: HumanAnswer) {
  openDecision(w, input); settleQuestion(w, `decision-${input.key}`, 1, receipt);
}
const artifactKey = text.annotate({ description: "Exact artifact revision key or content hash. Reuse this same string in acceptance review artifact, integrated evidence identity, and final accept artifact. This is not a participant identity." });
type NativeContext = Tool.Context;
export const buildPlugin = (options: { statePath?: string; reviewWindow?: number; storageBudget?: StoragePolicy } = {}) => Plugin.define({
  id: "rings-of-power",
  effect: ctx => Effect.gen(function* () {
    if (!isSupportedOpenCodeVersion(ctx.app.version)) throw new Error(`Rings ${RELEASE} requires OpenCode ${compatibility.minimum} or a later stable V2 release`);
    const path = options.statePath ?? (typeof ctx.options.statePath === "string" ? ctx.options.statePath : join(homedir(), ".local", "share", "rings-of-power", stable(ctx.location.project.canonical), "council.sqlite"));
    const opened = yield* Effect.try({ try: () => { if (!isAbsolute(path)) throw new Error("statePath must be absolute"); return new Store(path, undefined, {
      storage: options.storageBudget ?? (typeof ctx.options.budgetRoot === "string" ? { root: ctx.options.budgetRoot } : undefined),
    }); }, catch: error => error }).pipe(Effect.result);
    if (Result.isFailure(opened)) {
      const problem = `Rings store unavailable: ${storeOpenDiagnostic(path, opened.failure)}. History is preserved. Rings execution is disabled; unrelated non-Rings sessions remain available. Inspect this path, its access, journal state, and resource limit before a controlled recovery. Do not reset the store or configure a shared replacement statePath. No migration or in-memory recovery is performed.`;
      const ringsSession = (agent: string | undefined, metadata: Record<string, unknown> | undefined) => agent === primaryAgent || roleAgents.some(id => id === agent) || !!(metadata?.rings || metadata?.ringsControl);
      yield* ctx.session.hook("context", event => Effect.gen(function* () {
        const session = yield* ctx.session.get({ sessionID: Session.ID.make(event.sessionID) });
        if (ringsSession(event.agent, session.metadata)) throw new Error(problem);
      }).pipe(Effect.orDie));
      yield* ctx.tool.hook("execute.before", event => asToolError(Effect.gen(function* () {
        const session = yield* ctx.session.get({ sessionID: event.sessionID });
        if (ringsSession(event.agent, session.metadata)) throw new Error(problem);
      })));
      yield* ctx.permission.hook("evaluate", event => Effect.gen(function* () {
        const session = yield* ctx.session.get({ sessionID: event.sessionID });
        if (ringsSession(event.agent ?? session.agent, session.metadata)) { event.effect = "deny"; event.message = problem; }
      }).pipe(Effect.orDie));
      yield* ctx.rpc.register(Council, {
        council: () => Effect.die(new Error(problem)),
        doctor: () => Effect.succeed({ text: `## Rings Doctor: DISABLED\n${problem}` }),
      });
      yield* ctx.command.transform(nativeEditor => {
        const editor = outcomeEditor(ctx.session, nativeEditor);
        editor.add({ name: "rings-doctor", description: "Report why Rings is disabled without a model call.", execute: ({ sessionID }) => ctx.session.synthetic({ sessionID, text: `## Rings Doctor: DISABLED\n${problem}`, resume: false }).pipe(Effect.as(`## Rings Doctor: DISABLED\n${problem}`)) });
        for (const name of ["rings-stop", "rings-resume", "rings-correct", "rings-reconcile", "rings-council", "rings-resource-clear"]) editor.add({ name, description: "Rings is disabled until its store is repaired.", execute: () => Effect.fail(new Error(problem)) });
      });
      return;
    }
    const store = yield* Effect.acquireRelease(Effect.succeed(opened.success), store => Effect.sync(() => store.close()));
    const engine = new Engine(store, Date.now, options.reviewWindow);
    const statusEpoch = randomUUID();
    const retainedReferences = (sessionID: string, history: readonly SessionMessage.Info[]) => Effect.gen(function* () {
      const prior = ctx.storage ? yield* ctx.storage.get(retainedContextKey(sessionID)) : undefined;
      return yield* sync(() => retainContext(prior, sessionID, ctx.location.directory, messageReferences(history)).references);
    });
    // session.context intentionally omits compacted messages. Preserve original
    // root text BEFORE native compaction, including a plan written after the
    // planning council started/closed. No council mutation or wake is implied.
    yield* ctx.session.hook("compaction", event => Effect.gen(function* () {
      const native = yield* ctx.session.get({ sessionID: event.sessionID });
      const w = store.forSession(event.sessionID);
      if (native.parentID || native.location.directory !== ctx.location.directory ||
        !(native.agent === primaryAgent || w?.root === event.sessionID && w.directory === ctx.location.directory)) return;
      if (!ctx.storage) throw new Error("Durable native plan retention is unavailable; do not compact away the original source");
      const history = yield* ctx.session.context({ sessionID: event.sessionID });
      const prior = yield* ctx.storage.get(retainedContextKey(event.sessionID));
      const retained = yield* sync(() => retainContext(prior, event.sessionID, ctx.location.directory, messageReferences(history)));
      yield* ctx.storage.set(retainedContextKey(event.sessionID), retained);
    }).pipe(Effect.orDie));
    const handoffScopeStarted = Date.now();
    const nativeGoals = typeof ctx.rpc === "function" ? ctx.rpc(NativeGoal.Definition) : undefined;
    const nativeGoal = (sessionID: string) => nativeGoals
      ? nativeGoals.get({ sessionID }).pipe(Effect.option, Effect.map(Option.getOrUndefined))
      : Effect.succeed(undefined);
    const rememberedActivation = (sessionID: string) => Effect.gen(function* () {
      const native = yield* nativeGoal(sessionID);
      if (!native || native.status !== "active" || !ctx.storage) return;
      const value = yield* ctx.storage.get(activationKey(sessionID, native.id));
      if (!value) return;
      const activation = value as unknown as GoalActivation;
      yield* Effect.try(() => assertActivation(activation));
      if (activation.root !== sessionID || activation.id !== native.id || activation.objective !== native.objective) return;
      const stopped = (yield* ctx.storage.get(`delivery-human-stop:${sessionID}`)) as { at?: number } | undefined;
      if (stopped?.at && stopped.at >= activation.observedAt) return;
      return activation;
    });
    const captureNativeGoal = (sessionID: string) => Effect.gen(function* () {
      const native = yield* nativeGoal(sessionID);
      if (!native || native.status !== "active" || !ctx.storage) return;
      const existing = yield* ctx.storage.get(activationKey(sessionID, native.id));
      if (existing) return yield* rememberedActivation(sessionID);
      // Loading a new package must not execute a previously active live goal.
      // Fresh controller state is captured only in its own original-root turn.
      if (native.rounds !== 0 || native.updatedAt < handoffScopeStarted) return;
      const activation: GoalActivation = { controller: "opencode.goal", root: sessionID,
        id: native.id, objective: native.objective, boot: native.boot,
        updatedAt: native.updatedAt, observedAt: Math.max(Date.now(), native.updatedAt) };
      yield* Effect.try(() => assertActivation(activation));
      yield* ctx.storage.set(activationKey(sessionID, native.id), activation);
      return activation;
    });
    const handoffReady = (w: Workflow, sessionID: string) => Effect.gen(function* () {
      if (w.root !== sessionID || w.state !== "closed") return false;
      const native = yield* ctx.session.get({ sessionID: Session.ID.make(sessionID) });
      if (native.agent === "plan" || native.parentID || native.metadata?.ringsControl) return false;
      return !!(yield* rememberedActivation(sessionID));
    });

    const wakePreparedHandoff = (sessionID: string) => Effect.gen(function* () {
      const w = store.forSession(sessionID);
      if (!w || w.root !== sessionID || w.directory !== ctx.location.directory || !(yield* handoffReady(w, sessionID)) || !ctx.storage) return;
      const activation = yield* rememberedActivation(sessionID);
      if (!activation) return;
      const key = `delivery-mode-wake:${sessionID}:${activation.id}`;
      // Persist a distinct native-delivery intent first. A failed/unknown
      // receipt is never a reason to issue another wake on reload or switch.
      if (yield* ctx.storage.get(key)) return;
      const nativeID = `msg_${stable("delivery-mode-wake", sessionID, activation.id)}`;
      yield* ctx.storage.set(key, { nativeID, outcome: "unknown", nativeGoalID: activation.id });
      yield* ctx.session.synthetic({ sessionID: Session.ID.make(sessionID), id: SessionMessage.ID.make(nativeID),
        text: "The native mode now permits the already captured delivery goal. Retain the complete accepted plan and settled decisions. Use the direct verified rings_handoff adapter to obtain the single linked executor; do not ask the human to repeat the goal, plan or rubric.",
        metadata: { source: "rings-mode-handoff", nativeGoalID: activation.id } });
      yield* ctx.storage.set(key, { nativeID, outcome: "acknowledged", nativeGoalID: activation.id });
    });
    const scheduler = { lastSuccessfulTick: 0, lastError: "", failures: 0 };
    const initializationBlocked = new Set<string>();
    const initializationDeferred = new Set<string>();
    // A historic queued/delivered flag cannot survive reload as an execution
    // exemption. Preserve the facts; fresh native proof can restore status.
    for (const id of store.ids()) {
      try {
        const w = store.get(id)!;
        if (w.directory === ctx.location.directory && (w.rootStatus || w.state === "stopped" && w.humanExecution))
          store.change(id, `status-scope:${statusEpoch}`, state => { resetStatusScope(state!, statusEpoch); return state!; });
      } catch (error) {
        // Still install the indexed session guards. One invalid projection must
        // not abort plugin setup or release that target into the native runner.
        scheduler.lastError = `${id}: status receipt initialization failed (${error instanceof Error ? error.name : "unknown error"}). History preserved; indexed operations remain blocked.`;
        scheduler.failures++;
        initializationBlocked.add(id);
        if (error instanceof StorageBlockedError) initializationDeferred.add(id);
      }
    }
    const admissions = new Admissions(store);
    const nativeInFlight = new Set<string>();
    const deliveryInFlight = new Set<string>();
    const scope = yield* Effect.scope;
    const sync = <A>(f: () => A) => Effect.try({ try: f, catch: error => error });
    const requireInitialized = (w: Workflow) => {
      if (initializationBlocked.has(w.id)) throw new Error(`Rings workflow ${w.id} could not initialize its native status receipts. Managed work is blocked. Use /rings-doctor; repair the recorded store error before a controlled plugin reload. Never reset history or replay unknown work.`);
    };
    const mayRunStatus = (w: Workflow) => w.rootStatus?.epoch === statusEpoch && statusEligible(w);
    const readableCurrent = (sessionID: string) => sync(() => { const w = store.forSession(sessionID); if (!w || w.directory !== ctx.location.directory) throw new Error("No current-schema workflow. Start a fresh Ash-nazg workflow with rings.start. Legacy history is read-only."); return w; });
    const current = (sessionID: string) => readableCurrent(sessionID).pipe(Effect.tap(w => sync(() => requireInitialized(w))));
    const change = (id: string, operation: string, fn: (w: Workflow) => void) => sync(() => store.change(id, operation, w => { if (!w) throw new Error("Workflow missing"); fn(w); return w; }));
    const changeWhen = (id: string, operation: string, fn: (w: Workflow) => boolean) => sync(() => store.changeWhen(id, operation, w => { if (!w) throw new Error("Workflow missing"); return fn(w) ? w : undefined; }));
    const markNotified = (id: string, operation: string, reference: string) => engine.markNotified(id, operation, reference);
    const repairNotifications = (id: string) => {
      const w = store.get(id)!;
      if (w.state !== "active") return;
      for (const d of Object.values(w.dispatches)) if (d.state === "started" && d.generation === w.generation && d.revision === revision(w) && d.reference && !store.hasOperation(id, `notified:${d.id}`)) markNotified(id, `notified:${d.id}`, d.reference);
      for (const m of Object.values(w.messages)) if (m.state === "delivered" && m.generation === w.generation && m.revision === revision(w) && ["review", "disposition"].includes(m.kind) && m.reference && !store.hasOperation(id, `notified:${m.id}`)) markNotified(id, `notified:${m.id}`, m.reference);
    };
    const op = (c: NativeContext, suffix = "") => `${c.messageID}:${c.id}${suffix}`;
    const metadata = (w: Workflow, actor: string) => ({ schema: SCHEMA, workflow: w.id, root: w.root, actor });
    const cancelling = new Set<string>();
    // Retry timing is only a work limiter. It never confirms cancellation or
    // grants admission. Relevant native events and explicit reconciliation
    // permit fresh observations, without replaying native creation.
    const cancellationRetries = new Map<string, { token: string; attempts: number; next: number }>();
    const cancel = (id: string, options: { sessions?: string[]; rearm?: boolean } = {}) => Effect.gen(function* () {
      if (options.rearm) for (const sid of options.sessions ?? []) cancellationRetries.delete(`${id}:${sid}`);
      if (cancelling.has(id)) return;
      cancelling.add(id);
      try {
      for (const sid of Object.keys(store.get(id)!.cancellations)) {
        if (options.sessions && !options.sessions.includes(sid)) continue;
        const w = store.get(id)!; const status = w.cancellations[sid];
        const key = `${id}:${sid}`;
        if (!status || status === "confirmed") { cancellationRetries.delete(key); continue; }
        // A fresh human status turn is read-only while stopped. It is not the
        // pre-Stop execution. Never interrupt it to settle an older obligation;
        // preserve that obligation and inspect after the status turn ends.
        if (sid === w.root && w.state === "stopped" && mayRunStatus(w)) continue;
        const token = `${w.generation}:${revision(w)}:${status}`;
        const retry = cancellationRetries.get(key);
        const retryNow = yield* Clock.currentTimeMillis;
        if (retry?.token === token && (retry.attempts >= 8 || retryNow < retry.next)) continue;
        const attempts = retry?.token === token ? retry.attempts + 1 : 1;
        const attempt = { token, attempts, next: retryNow + Math.min(60000, 1000 * 2 ** (attempts - 1)) };
        cancellationRetries.set(key, attempt);
        let recordedStatus: string | undefined;
        yield* ctx.session.interrupt({ sessionID: Session.ID.make(sid), resume: false }).pipe(
          Effect.timeout("5 seconds"),
          Effect.andThen(Effect.gen(function* () {
            const native = yield* ctx.session.get({ sessionID: Session.ID.make(sid) });
            let idle = !busy(native, DateTime.toEpochMillis);
            let joined = false;
            if (!idle && (w.state === "closed" || w.state === "stopped")) {
              const busyAtInspection = native.time.busy && DateTime.toEpochMillis(native.time.busy);
              // A queued post-Stop/close wake is fenced at context preparation. The
              // native coordinator can finish that interrupted run without
              // updating its historical busy/idle projection. Do not infer idle
              // from interrupt's acknowledgement or active-list absence: join
              // the actual coordinator AFTER our interrupt request, bounded so
              // cancelling the current caller can never wait on itself forever.
              joined = Option.isSome(yield* ctx.session.wait({ sessionID: Session.ID.make(sid) }).pipe(Effect.timeoutOption("50 millis")));
              if (joined) {
                const after = yield* ctx.session.get({ sessionID: Session.ID.make(sid) });
                // A newer busy epoch invalidates this join's evidence. Native
                // execution-start also re-arms the durable cancellation token.
                idle = !busy(after, DateTime.toEpochMillis) || busyAtInspection !== undefined && !!after.time.busy
                  && DateTime.toEpochMillis(after.time.busy) === busyAtInspection;
              }
            }
            yield* changeWhen(id, `cancel-confirm:${sid}:${joined ? "native-idle-join:" : ""}${randomUUID()}`, s => {
              if (s.sequence !== w.sequence || s.generation !== w.generation || revision(s) !== revision(w) || s.cancellations[sid] !== status) return false;
              const crossing = Object.values(s.background).some(b => b.sessionID === sid && b.kind === "delivery-admission")
                || Object.values(s.dispatches).some(d => !!s.background[admissionKey(d.id)] && (d.sessionID === sid || d.observedSessions?.includes(sid)));
              const next = crossing || !idle ? "unconfirmed: native admission or execution remains in flight" : "confirmed";
              if (s.cancellations[sid] === next) return false;
              s.cancellations[sid] = next;
              if (s.cancellations[sid] === "confirmed") delete s.background[`execution:${sid}`];
              recordedStatus = next;
              return true;
            });
          })),
          Effect.catchCause(cause => {
            if (Cause.hasInterrupts(cause)) return Effect.interrupt;
            return changeWhen(id, `cancel-error:${sid}:${randomUUID()}`, s => {
              const next = `unconfirmed: ${String(Cause.squash(cause)).slice(0, 2000)}`;
              if (s.sequence !== w.sequence || s.generation !== w.generation || revision(s) !== revision(w) || s.cancellations[sid] !== status || status === next) return false;
              s.cancellations[sid] = next; recordedStatus = next; return true;
            });
          }),
        );
        const latest = store.get(id)!;
        // A relevant native event can rearm this exact session while inspection
        // is suspended. An old attempt must not consume that new epoch's budget.
        if (cancellationRetries.get(key) !== attempt) continue;
        if (latest.generation === w.generation && revision(latest) === revision(w)
          && latest.cancellations[sid] === (recordedStatus ?? status) && latest.cancellations[sid] !== "confirmed")
          cancellationRetries.set(key, { token: `${latest.generation}:${revision(latest)}:${latest.cancellations[sid]}`, attempts, next: (yield* Clock.currentTimeMillis) + Math.min(60000, 1000 * 2 ** (attempts - 1)) });
        else cancellationRetries.delete(key);
      }
      } finally { cancelling.delete(id); }
    });
    const stopNative = (id: string, operation: string) => Effect.gen(function* () {
      const nativeID = `msg_${stable("stop-native-boundary", id, operation)}`;
      if (store.resources()?.blocked) {
        const stopped = yield* sync(() => store.recoverResourceStop(() => engine.stop(id, operation)));
        // Only explicit human Stop reaches this recovery path. Save Stop
        // first, then request interrupts without inventing durable receipts.
        for (const sid of new Set(Object.values(stopped.actors).flatMap(actor => actor.sessionID ? [actor.sessionID] : [])))
          yield* ctx.session.interrupt({ sessionID: Session.ID.make(sid), resume: false }).pipe(Effect.timeout("5 seconds"), Effect.catchCause(() => Effect.void));
        return;
      }
      const stopped = yield* sync(() => engine.stop(id, operation, { epoch: statusEpoch, nativeID }));
      if (stopped.state === "closed") return;
      let boundaryProblem = "";
      yield* ctx.session.synthetic({
        sessionID: Session.ID.make(stopped.root), id: SessionMessage.ID.make(nativeID),
        text: stopBoundaryText(id, stopped.generation),
        metadata: { ringsStopBoundary: nativeID, workflow: id, generation: stopped.generation },
        delivery: "queue", resume: false,
      }).pipe(Effect.timeout("5 seconds"), Effect.catchCause(cause => {
        if (Cause.hasInterrupts(cause)) return Effect.interrupt;
        return changeWhen(id, `stop-boundary-error:${nativeID}`, state => {
          if (state.rootStatus?.boundary?.nativeID !== nativeID) return false;
          const problem = `Stop is enforced, but native ordering-boundary admission is unconfirmed: ${String(Cause.squash(cause)).slice(0, 1500)}. Do not infer delivery or replay an unknown operation.`;
          boundaryProblem = problem;
          if (state.rootStatus.problem === problem) return false;
          state.rootStatus.problem = problem; return true;
        }).pipe(Effect.asVoid);
      }));
      yield* cancel(id);
      if (boundaryProblem) throw new Error(boundaryProblem);
    });
    const drain = (id: string) => Effect.suspend(() => {
      store.assertResources();
      const w = store.get(id)!;
      // Avoid durable lease churn when no deliverable message exists. All
      // authority and lifecycle predicates are checked again under admission.
      if (w.state === "stopped" || !noPending(w) || !Object.values(w.messages).some(m => {
        const target = w.actors[m.to]?.sessionID; const assignment = w.actors[m.to]?.assignment;
        return ["pending", "sending"].includes(m.state) && m.generation === w.generation && m.revision === revision(w)
          && (w.state !== "closed" || m.kind === "acceptance") && !!target && !w.cancellations[target]
          && (!assignment || w.assignments[assignment]?.state !== "stale");
      })) return Effect.void;
      return admissions.run(id, owned => Effect.gen(function* () {
        const initial = store.get(id)!;
        for (const m of Object.values(initial.messages)) {
          if (!["pending", "sending"].includes(m.state)) continue;
          const latest = store.get(id)!; const live = latest.messages[m.id]!;
          if (!owned() || !noPending(latest) || live.state === "cancelled" || latest.state === "stopped" || live.generation !== latest.generation || live.revision !== revision(latest)) continue;
          if (latest.state === "closed" && live.kind !== "acceptance") continue;
          const target = latest.actors[m.to]?.sessionID; if (!target) continue;
          const assignment = latest.actors[m.to]?.assignment;
          if (latest.cancellations[target] || assignment && latest.assignments[assignment]?.state === "stale") continue;
          // The intent and a second synchronous predicate precede native I/O. The
          // native inbox is not part of this transaction: reconcile after return.
          store.change(id, `sending:${m.id}:${randomUUID()}`, w => { if (!w) throw new Error("Workflow missing"); w.messages[m.id]!.state = "sending"; w.background[admissionKey(m.id)] = { sessionID: target, kind: "delivery-admission" }; return w; });
          const envelope = nativeEnvelopeText(m);
          const fence = store.get(id)!;
          if (!owned() || !noPending(fence) || fence.messages[m.id]!.state !== "sending" || fence.generation !== m.generation || revision(fence) !== m.revision || fence.cancellations[target]) {
            store.change(id, `delivery-withdraw:${m.id}:${randomUUID()}`, w => { delete w!.background[admissionKey(m.id)]; return w!; }); continue;
          }
          let admitted = false;
          deliveryInFlight.add(m.id);
          yield* ctx.session.synthetic({ sessionID: Session.ID.make(target), id: SessionMessage.ID.make(live.nativeID), text: envelope, metadata: { ringsMessage: m.id, sender: m.from, workflow: id }, delivery: "queue", resume: true }).pipe(
            Effect.tap(() => Effect.sync(() => { admitted = true; })),
            Effect.onExit(exit => Effect.sync(() => {
              store.change(id, `delivery-outcome:${m.id}:${randomUUID()}`, w => {
                if (!w) throw new Error("Workflow missing");
                delete w.background[admissionKey(m.id)];
                deliveryInFlight.delete(m.id);
                const invalid = !noPending(w) || w.state === "stopped" || w.generation !== m.generation || revision(w) !== m.revision || w.messages[m.id]!.state === "cancelled" || !!w.cancellations[target] || !owned();
                if (invalid) { w.cancellations[target] = `pending:${randomUUID()}`; w.messages[m.id]!.state = "cancelled"; }
                else if (admitted) w.messages[m.id]!.state = "delivered";
                else w.messages[m.id]!.error = String(exit);
                return w;
              });
            })),
            Effect.catchCause(cause => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.void),
          );
          const delivered = store.get(id)!.messages[m.id]!;
          if (admitted && delivered.state === "delivered" && ["review", "disposition"].includes(m.kind) && m.reference) yield* sync(() => markNotified(id, `notified:${m.id}`, m.reference!));
          yield* cancel(id);
        }
    }));
    });
    const dispatch = (workflowID: string, d: Dispatch, context: NativeContext) => asToolError(Effect.gen(function* () {
      let w = store.get(workflowID)!;
      if (w.state !== "active" || d.generation !== w.generation || d.revision !== revision(w) || Object.values(w.humanInputs).some(i => i.state === "pending")) return;
      const actor = w.actors[d.actor]!; const parent = w.actors[d.parent]!;
      if (parent.sessionID !== context.sessionID) throw new Error("Dispatch must execute in the registered parent session");
      const profile = yield* ctx.agent.get({ agentID: Agent.ID.make(roleAgent(actor.role)) });
      if (!profile.data.model) throw new Error(`Explicit model required for ${roleAgent(actor.role)}; model inheritance is not supported`);
      const native = (yield* ctx.tool.list()).find(t => t.id === "subagent");
      if (!native || typeof native.execute !== "function") throw new Error("Native subagent executor is unavailable or unsupported");
      let claimed = false;
      yield* admissions.run(w.id, owned => Effect.sync(() => {
        store.change(w.id, `dispatch-claim:${d.id}:${randomUUID()}`, state => {
          if (!state) throw new Error("Workflow missing");
          const live = state.dispatches[d.id]!;
          if (!owned() || state.state !== "active" || !noPending(state) || !authorizedActor(state, d.actor) || live.generation !== state.generation || live.revision !== revision(state) || live.state !== "pending") return state;
          const boundActor = state.actors[d.actor]!;
          if (boundActor.sessionID || Object.values(state.dispatches).some(other => other.id !== d.id && other.actor === d.actor && ["starting", "uncertain"].includes(other.state))) return state;
          if (Object.values(state.cancellations).some(status => status !== "confirmed")) return state;
          live.state = "starting"; state.background[admissionKey(d.id)] = { sessionID: context.sessionID, kind: `native-admission:${context.messageID}` }; claimed = true;
          return state;
        });
      }));
      if (!claimed) return;
      const marker = `[Rings dispatch ${d.id}; actor ${d.actor}; objective ${d.revision}]`;
      if (!currentDispatch(store.get(workflowID)!, store.get(workflowID)!.dispatches[d.id]!)) {
        yield* change(workflowID, `native-withdraw:${d.id}:${randomUUID()}`, state => { delete state.background[admissionKey(d.id)]; });
        nativeInFlight.delete(d.id);
        return;
      }
      let admitted = false;
      nativeInFlight.add(d.id);
      yield* native.execute({ agent: roleAgent(actor.role), description: `${names[roleAgent(actor.role)]}: ${d.actor}`, prompt: marker + "\n" + d.text }, {
        ...context,
        progress: update => Effect.gen(function* () {
          if (typeof update.sessionID === "string") {
            const sid = Session.ID.make(update.sessionID);
            const allowed = observe(store, workflowID, d.id, sid);
            if (!allowed) {
              yield* cancel(workflowID);
              return yield* Effect.fail(new Tool.Error({ message: "Dispatch cancelled before prompt admission" }));
            }
            const child = yield* ctx.session.get({ sessionID: sid });
            // Do not mutate native policy. The permission hook intersects native
            // policy layers at evaluation, preserving their ordered exceptions.
            yield* ctx.session.update({ sessionID: sid, metadata: { ...child.metadata, rings: metadata(store.get(workflowID)!, d.actor) } });
            if (!currentDispatch(store.get(workflowID)!, store.get(workflowID)!.dispatches[d.id]!)) {
              invalidateObserved(store, workflowID, d.id); yield* cancel(workflowID);
              return yield* Effect.fail(new Tool.Error({ message: "Dispatch fenced during progress" }));
            }
          }
          yield* context.progress(update);
        }).pipe(Effect.orDie),
      }).pipe(Effect.tap(result => sync(() => {
        const output = result.output as { sessionID?: unknown } | undefined;
        const returnedIDs = [result.metadata?.sessionID, output?.sessionID];
        for (const sid of returnedIDs) if (typeof sid === "string" && !store.get(workflowID)!.dispatches[d.id]!.observedSessions?.includes(sid)) {
          if (!observe(store, workflowID, d.id, sid)) throw new Error("Unexpected or fenced native session discovered in dispatch return");
        }
        admitted = true;
        const latest = store.get(workflowID)!;
        const live = latest.dispatches[d.id]!;
        const terminalExecution = live.error?.startsWith("Native execution failed after admission:") || live.error?.startsWith("Native actor became idle without rings.result");
        const knownAdmission = terminalExecution && latest.state === "active" && noPending(latest) && live.generation === latest.generation && live.revision === revision(latest) && live.state === "starting" && !!live.sessionID && !latest.cancellations[live.sessionID];
        if ((nativeInFlight.has(d.id) && confirmedAdmission(latest, live, context.sessionID)) || knownAdmission) {
          const settled = engine.transitionDispatch(workflowID, d.id, "started", live.error);
          if (settled.dispatches[d.id]!.state === "started" && d.reference) markNotified(workflowID, `notified:${d.id}`, d.reference);
        } else {
          engine.transitionDispatch(workflowID, d.id, "uncertain", "Native admission crossed a lifecycle or human-classification fence");
          invalidateObserved(store, workflowID, d.id);
        }
      })), Effect.catchCause(cause => Effect.gen(function* () {
        const latest = store.get(workflowID)!;
        const live = latest.dispatches[d.id]!;
        const definite = !(live.observedSessions?.length || live.sessionID) && definiteNativeRefusal(Cause.squash(cause));
        yield* sync(() => engine.transitionDispatch(workflowID, d.id, definite ? "failed" : "uncertain", String(Cause.squash(cause))));
        if (!currentDispatch(latest, live)) invalidateObserved(store, workflowID, d.id);
        if (Cause.hasInterrupts(cause)) return yield* Effect.interrupt;
        return yield* Effect.fail(Cause.squash(cause));
      })), Effect.onExit(() => Effect.gen(function* () {
        const latest = store.get(workflowID)!; const live = latest.dispatches[d.id]!;
        if (!admitted || latest.state !== "active" || live.generation !== latest.generation || live.revision !== revision(latest) || !noPending(latest)) invalidateObserved(store, workflowID, d.id);
        yield* change(workflowID, `native-settled:${d.id}:${randomUUID()}`, state => { delete state.background[admissionKey(d.id)]; });
        nativeInFlight.delete(d.id);
        yield* cancel(workflowID);
      })), Effect.ensuring(Effect.sync(() => { nativeInFlight.delete(d.id); })));
      w = store.get(workflowID)!;
      yield* drain(w.id);
    }));
    const dispatchPending = (id: string, c: NativeContext) => Effect.gen(function* () {
      const w = store.get(id)!;
      const pending = Object.values(w.dispatches).filter(d => d.state === "pending" && w.actors[d.parent]?.sessionID === c.sessionID);
      const failures: Array<{ id: string; error: string; state: string; next: string }> = [];
      for (const d of pending) yield* dispatch(id, d, c).pipe(Effect.catch(error => Effect.gen(function* () {
        const live = store.get(id)!.dispatches[d.id]!;
        failures.push({ id: d.id, error: String(error).slice(0, 2000), state: live.state,
          next: live.state === "pending" ? "Repair the resolved role profile or native executor, then inspect and continue from this registered parent. No child admission is claimed." : "Inspect the persisted native outcome. Never replay an uncertain start." });
        yield* Effect.logWarning("Rings dispatch failed", { workflow: id, dispatch: d.id, error: String(error) });
      })));
      return failures;
    });
    const publicState = (s: Workflow) => ({ continuity: s.continuity, goal: s.goal, goalStatus: goalSummary(s), workflow: s.id, state: s.state, revision: revision(s), sequence: s.sequence, acceptedArtifact: s.acceptedArtifact, coordination: s.coordination, authority: Object.fromEntries(Object.keys(s.actors).map(id => [id, authority(s, id)])), objective: s.objectives.at(-1), actors: s.actors, assignments: s.assignments, reviews: s.reviews, concerns: s.concerns, evidence: s.evidence, pendingHuman: s.humanInputs, dispatches: Object.values(s.dispatches).map(d => ({ id: d.id, actor: d.actor, state: d.state, sessionID: d.sessionID, observedSessions: d.observedSessions, generation: d.generation, revision: d.revision, reference: d.reference, error: d.error })), messages: Object.values(s.messages).map(m => ({ id: m.id, nativeID: m.nativeID, to: m.to, kind: m.kind, state: m.state, generation: m.generation, revision: m.revision, reference: m.reference, error: m.error })), cancellations: s.cancellations, background: s.background });
    const after = (w: Workflow, c: NativeContext) => Effect.gen(function* () {
      yield* cancel(w.id);
      const attemptedFailures = yield* dispatchPending(w.id, c); yield* drain(w.id); const s = store.get(w.id)!;
      const failures = [...new Map([...Object.values(s.dispatches).filter(d => d.state === "failed" || d.state === "uncertain").map(d => ({ id: d.id, error: d.error })), ...attemptedFailures].map(f => [f.id, f])).values()];
      return { content: JSON.stringify({ workflow: s.id, goal: goalSummary(s), state: s.state, revision: revision(s), coordination: decisionSummary(s), authority: authority(s, engine.actor(s, c.sessionID).id), actors: Object.values(s.actors).map(a => ({ id: a.id, role: a.role, sessionID: a.sessionID })), assignments: Object.values(s.assignments).map(a => ({ id: a.id, actor: a.actor, state: a.state, supersededBy: a.supersededBy, decisions: a.decisions, scopeVersion: a.scopeVersion })), reviews: Object.values(s.reviews).map(r => ({ id: r.id, perspective: r.perspective, milestone: r.milestone, artifact: r.artifact, state: r.state })), concerns: Object.values(s.concerns).map(c => ({ id: c.id, disposition: c.disposition })), evidence: Object.values(s.evidence).map(e => ({ id: e.id, identity: e.identity, result: e.result })), failures }) };
    });
    yield* ctx.agent.transform(editor => {
      editor.update(primaryAgent, a => { a.name = Agent.Name.make("Ash-nazg"); a.hidden = false; a.mode = "primary"; a.description = descriptions[primaryAgent]!; });
      for (const id of roleAgents) editor.update(id, a => { a.name = Agent.Name.make(names[id]!); a.hidden = true; a.mode = "subagent"; a.description = descriptions[id]!; });
    });
    yield* ctx.permission.hook("evaluate", event => Effect.gen(function* () {
      const w = store.forSession(event.sessionID);
      if (!w || w.directory !== ctx.location.directory) return;
      try { store.assertResources(); } catch (error) {
        if (!readOnlyPermission(event.action)) { event.effect = "deny"; event.message = String(error); }
        return;
      }
      if (initializationBlocked.has(w.id)) { event.effect = "deny"; event.message = "Rings native status initialization is unverified; managed authority remains blocked. Use /rings-doctor."; return; }
      if (event.action === "edit") {
        try { assertArtifactWrite(w, engine.actor(w, event.sessionID).id, event.resources); }
        catch (error) { event.effect = "deny"; event.message = String(error); return; }
      }
      if (event.sessionID === w.root) {
        if (w.state !== "active" && !readOnlyPermission(event.action) &&
          !(event.action === "rings_handoff" && (yield* handoffReady(w, event.sessionID)))) event.effect = "deny";
        return;
      }
      const policies: Array<Array<{ action: string; resource: string; effect: "allow" | "ask" | "deny" }>> = [];
      let actor: Workflow["actors"][string] | undefined = engine.actor(w, event.sessionID);
      const child = yield* ctx.session.get({ sessionID: event.sessionID });
      if (!child.agent) throw new Error("Managed native session has no explicit agent policy");
      const profile = yield* ctx.agent.get({ agentID: child.agent });
      policies.push([...profile.data.permissions]);
      while (actor) {
        if (!actor.sessionID) throw new Error("Managed native permission ancestry is incomplete");
        const session = yield* ctx.session.get({ sessionID: Session.ID.make(actor.sessionID) });
        // Role profiles remain local: a read-only coordinator may delegate an
        // editing worker. Explicit session policy is a live delegation cap.
        // Unmatched cap rules are neutral, not an invented approval request.
        if (session.permissions?.length) policies.push([{ action: "*", resource: "*", effect: "allow" }, ...session.permissions]);
        actor = w.actors[actor.parent];
      }
      event.effect = intersectNativePolicies(event.effect, event.action, event.resources, policies);
      const latest = store.get(w.id)!;
      const mode = actorMode(latest, engine.actor(latest, event.sessionID).id);
      if (latest.state !== "active" || !noPending(latest) || mode === "fenced" || mode === "readonly" && !readOnlyPermission(event.action)) event.effect = "deny";
    }).pipe(Effect.orDie));
    yield* ctx.session.hook("context", event => Effect.gen(function* () {
      const nativeSession = yield* ctx.session.get({ sessionID: Session.ID.make(event.sessionID) });
      if (nativeSession.metadata?.ringsControl) {
        for (const name of Object.keys(event.tools)) if (!["read", "grep", "glob"].includes(name)) delete event.tools[name];
        event.system.push({ type: "text", text: "This is an unsupported legacy Rings session. It is historical and read-only. Do not resume orchestration. Start a fresh Ash-nazg session for new work." });
        return;
      }
      const found = store.forSession(event.sessionID);
      const w = found?.directory === ctx.location.directory ? found : undefined;
      if (!nativeSession.parentID && (!w && event.agent === primaryAgent || w?.root === event.sessionID))
        yield* captureNativeGoal(event.sessionID);
      const canHandoff = !!w && !initializationBlocked.has(w.id) && (yield* handoffReady(w, event.sessionID));
      if (canHandoff) event.system.push({ type: "text", text: "A separate native user goal is verified and captured for this original root. The preceding closed council is retained history, not an instruction to ask the user for a fresh session or pasted plan. Invoke the direct native rings_handoff tool once with your interpretation, constraints and acceptance for the NEW objective; use kind=assessment only when the user actually requested assessment or planning. This transfers the full retained context and settled decisions to one linked executor. Generic execute remains fenced until that handoff is admitted. Never bypass Stop, Plan mode, native permissions or an unknown operation." });
      if (w) {
        requireInitialized(w);
        store.assertResources();
        // Discovered duplicate/unbound children are managed cancellation
        // obligations, never an unregistered escape from the model-step fence.
        if (!Object.values(w.actors).some(a => a.sessionID === event.sessionID)) return yield* Effect.interrupt;
        const actor = engine.actor(w, event.sessionID);
        // Only the decision-bound native adapter may invoke a question. Hiding
        // is convenience; execute.before independently enforces the rule.
        delete event.tools.question;
        event.system.push({ type: "text", text: `Authoritative actor authority: ${JSON.stringify(authority(w, actor.id))}. Decision details are shared through rings.status; the digest below identifies current versions. Do not infer a parent fence from reported children. Decisions are not humanInputs: a pending question holds only its recorded dependents.` });
        if (!w.coordination) {
          for (const name of Object.keys(event.tools)) if (!readOnlyTool(name) && !(canHandoff && name === "rings_handoff")) delete event.tools[name];
          event.system.push({ type: "text", text: "Existing history is supported but new coordination needs explicit human /rings-stop then /rings-upgrade. Do not start a replacement workflow." });
        }
        // A stopped root can answer status questions. Its tools still cannot dispatch.
        if (w.state !== "active" && actor.role !== "ash-nazg" || w.state === "stopped" && !mayRunStatus(w)) return yield* Effect.interrupt;
        if (actor.role !== "ash-nazg") {
          if (actorMode(w, actor.id) === "fenced") return yield* Effect.interrupt;
          let ancestor: typeof actor | undefined = actor;
          while (ancestor) {
            const assignment = ancestor.assignment && w.assignments[ancestor.assignment];
            if (ancestor.sessionID && w.cancellations[ancestor.sessionID] || assignment && (assignment.state === "stale" || assignment.revision !== revision(w))) return yield* Effect.interrupt;
            ancestor = w.actors[ancestor.parent];
          }
          // Classification is owned by original Ash. Pause managed participants
          // at every native context preparation, not only at their tool calls.
          if (!noPending(w)) return yield* Effect.interrupt;
        }
        if (w.state !== "active" || actorMode(w, actor.id) === "readonly") {
          for (const name of Object.keys(event.tools)) if (!readOnlyTool(name) && !(canHandoff && name === "rings_handoff")) delete event.tools[name];
          event.system.push({ type: "text", text: "This turn is read-only. Do not invoke execute, shell, edit, MCP or other side-effecting tools. A reported/accepted assignment of yours or an ancestor restricts the CURRENT and subsequent turns until authority is explicitly restored; a stopped workflow remains stopped. This notice alone does not establish an earlier breach. Assess past calls against their contemporaneous human/native permissions, context, and receipts; successful receipts never override human restrictions. Do not assert past permission without that context. Report specific denials or genuine uncertainty only when materially relevant. Use the direct native rings_control tool for status, classification (original Ash only), or an attributed clarification message while the workflow is active. Rework/resume must restore authority before changing artifacts." });
        }
        event.system.push({ type: "text", text: `Current Rings workflow: ${w.id}. Your actor ID: ${actor.id}. Objective revision: ${revision(w)}. Lifecycle: ${w.state}. Pending original human input: ${JSON.stringify(Object.fromEntries(Object.entries(w.humanInputs).filter(([, i]) => i.state === "pending")))}. Assignment: ${actor.assignment ?? "none"}.\nCurrent objective: ${JSON.stringify(w.objectives.at(-1))}.\n${coordinationDigest(w, actor.id)}` });
      }
      const instruction = instructions[event.agent];
      if (instruction) event.system.push({ type: "text", text: instruction });
    }).pipe(Effect.orDie));
    yield* ctx.tool.hook("execute.before", event => asToolError(Effect.gen(function* () {
      const session = yield* ctx.session.get({ sessionID: event.sessionID });
      if (session.metadata?.ringsControl && !["read", "grep", "glob"].includes(event.tool)) return yield* Effect.fail(new Tool.Error({ message: "Legacy Rings history is read-only. Start a fresh Ash-nazg session." }));
      if (event.tool === "subagent" && store.forSession(event.sessionID)) return yield* Effect.fail(new Tool.Error({ message: "Use typed Rings assignment tools in this workflow. They invoke the native executor with the same permission and depth checks." }));
      const w = store.forSession(event.sessionID);
      if (w && w.directory === ctx.location.directory) {
        requireInitialized(w);
        if (!readOnlyTool(event.tool)) store.assertResources();
        const actor = engine.actor(w, event.sessionID);
        const mode = actorMode(w, actor.id);
        if (event.tool === "rings_handoff" && (yield* handoffReady(w, event.sessionID))) return;
        if (event.tool === "question") throw new Error("One human interface: use direct rings_decision_ask from original Ash for an existing human-owned decision. GM resolves delegated choices or commissions a Wizard; do not open a second dialog.");
        if (!w.coordination && !readOnlyTool(event.tool)) throw new Error("Existing workflow needs explicit stopped /rings-upgrade; history is preserved");
        if ((w.state !== "active" && actor.role === "ash-nazg" || mode === "readonly") && !readOnlyTool(event.tool)) throw new Error("This actor is read-only; execute, shell, edit and unknown/MCP tools require explicit resume or rework");
        if (mode === "fenced" && actor.role !== "ash-nazg") throw new Error("Actor has uncertain or cancelled native authority; human reconciliation is required");
        if (actor.role !== "ash-nazg" && (w.state !== "active" || !!w.cancellations[event.sessionID] || !noPending(w) || actor.assignment && (w.assignments[actor.assignment]?.state === "stale" || w.assignments[actor.assignment]?.revision !== revision(w)))) throw new Error("Managed actor is fenced by workflow lifecycle or pending human classification");
      }
    })));
    // A terminal native coordinator can retain its historical busy timestamp.
    // Reuse the bounded positive join; never infer completion from absence or
    // clear admission/cancellation obligations. Exact record/sequence checks
    // prevent an older observation from deleting a newer native execution.
    const reconcileExecutionActivity = (id: string, owned = () => true, onlySessions?: ReadonlySet<string>) => Effect.gen(function* () {
      for (const [key, activity] of Object.entries(store.get(id)!.background)) {
        if (!owned()) return;
        if (!activity.kind.startsWith("native-execution:")) continue;
        if (onlySessions && !onlySessions.has(activity.sessionID)) continue;
        const snapshot = store.get(id)!;
        if (snapshot.background[key]?.kind !== activity.kind || snapshot.background[key]?.sessionID !== activity.sessionID) continue;
        const sid = Session.ID.make(activity.sessionID);
        const idle = yield* nativeIdleProof(() => ctx.session.get({ sessionID: sid }), () => ctx.session.wait({ sessionID: sid }), DateTime.toEpochMillis);
        if (idle) yield* changeWhen(id, `idle-reconcile:${key}:${randomUUID()}`, state => {
          if (!owned() || state.sequence !== snapshot.sequence || state.background[key]?.kind !== activity.kind || state.background[key]?.sessionID !== activity.sessionID) return false;
          delete state.background[key]; return true;
        });
      }
    });
    const quiescent = (w: Workflow, assignment: string) => Effect.gen(function* () {
      const t = w.assignments[assignment]; if (!t) throw new Error("Assignment missing");
      const actors = new Set([t.actor]);
      for (let size = -1; size !== actors.size;) { size = actors.size; for (const a of Object.values(w.actors)) if (actors.has(a.parent)) actors.add(a.id); }
      const ds = Object.values(w.dispatches).filter(d => actors.has(d.actor));
      const sessions = new Set([...Object.values(w.actors).filter(a => actors.has(a.id)).flatMap(a => a.sessionID ? [a.sessionID] : []), ...ds.flatMap(d => [...d.observedSessions ?? [], ...d.sessionID ? [d.sessionID] : []])]);
      if (ds.some(d => ["pending", "starting", "uncertain"].includes(d.state)) || Object.values(w.background).some(b => sessions.has(b.sessionID)) || [...sessions].some(s => w.cancellations[s] && w.cancellations[s] !== "confirmed")) throw new Error("Owned native work is not quiescent; yield and inspect its actual outcome");
      for (const sid of sessions) if (!(yield* nativeIdleProof(() => ctx.session.get({ sessionID: Session.ID.make(sid) }), () => ctx.session.wait({ sessionID: Session.ID.make(sid) }), DateTime.toEpochMillis))) throw new Error("Reporter/descendant remains busy; yield until native idle");
      if (store.get(w.id)!.sequence !== w.sequence) throw new Error("Workflow changed during quiescence inspection; inspect again");
    });
    yield* ctx.tool.transform(editor => {
      editor.namespace({ name: "rings", description: "Current-schema council coordination. Identity is derived from the calling session." });
      editor.add({ name: "handoff", description: "Original root only: use one freshly verified native goal activation to execute after a closed planning council. Carries the full plan, settled decisions and failures without reopening history or changing native permissions. Never resumes Stop or Plan mode.", input: toolInput(Schema.Struct({ interpretation: text, constraints: Schema.String, acceptance: text, kind: Schema.optionalKey(Schema.Literals(["delivery", "assessment"])) })), options: { namespace: "rings", codemode: false, permission: "rings_handoff" }, execute: (input, c) => asToolError(Effect.gen(function* () {
        const activation = yield* rememberedActivation(c.sessionID);
        if (!activation) throw new Error("No fresh verified native goal activation; prose, metadata and deployment do not authorize handoff");
        const w = yield* current(c.sessionID);
        if (w.root !== c.sessionID) throw new Error("Handoff belongs to the original human-facing root");
        if (w.continuity?.nativeGoalID === activation.id) return { content: JSON.stringify(publicState(w)) };
        if (!(yield* handoffReady(w, c.sessionID))) throw new Error("Handoff requires a closed predecessor and a writable native mode; it never bypasses Stop or Plan");
        yield* guardedHumanChange(w, c.sessionID, () => true);
        const snapshots = store.writerEpoch() === 1 ? store.list() : [w];
        for (const state of snapshots) {
          if (state.directory !== w.directory || !["closed", "stopped"].includes(state.state) || Object.keys(state.background).length ||
            Object.values(state.cancellations).some(s => s !== "confirmed") ||
            Object.values(state.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state)) ||
            Object.values(state.messages).some(m => m.state === "sending")) throw new Error("Writer compatibility upgrade is blocked by active or unconfirmed councils; no goal was started");
          const sessions = new Set([...Object.values(state.actors).flatMap(a => a.sessionID ? [a.sessionID] : []),
            ...Object.values(state.dispatches).flatMap(d => [...d.observedSessions ?? [], ...d.sessionID ? [d.sessionID] : []])]);
          for (const session of sessions) if (session !== c.sessionID) {
            const sid = Session.ID.make(session);
            if (!(yield* nativeIdleProof(() => ctx.session.get({ sessionID: sid }), () => ctx.session.wait({ sessionID: sid }), DateTime.toEpochMillis)))
              throw new Error("Native quiescence remains unconfirmed; no linked execution was started");
          }
        }
        const history = yield* ctx.session.context({ sessionID: c.sessionID });
        const references = yield* retainedReferences(c.sessionID, history);
        const live = yield* ctx.session.get({ sessionID: c.sessionID });
        const stillAuthorized = yield* rememberedActivation(c.sessionID);
        if (live.agent === "plan" || !stillAuthorized || stillAuthorized.id !== activation.id) throw new Error("Native goal or execution mode changed; handoff was not admitted");
        const next = yield* sync(() => {
          if (snapshots.some(state => store.get(state.id)?.sequence !== state.sequence || store.leased(state.id, Date.now()))) throw new Error("Workflow or admission changed during handoff inspection; inspect the retained outcome");
          // A fresh native human delivery activation authorizes only this new
          // executor. The compatibility upgrade changes no historical council
          // and still refuses every active council or outstanding lease.
          if (store.writerEpoch() === 1) store.upgradeWriterEpoch();
          return engine.startLinked(c.sessionID, w.directory, activation, input, references);
        });
        yield* ctx.session.update({ sessionID: c.sessionID, metadata: { ...live.metadata, rings: metadata(next, "ash") } });
        return yield* after(next, c);
      })) });

      editor.add({ name: "control", description: "Direct read-only Rings control: bounded status and lossless section/id/offset/limit pages; original-Ash classification; attributed clarification. Never runs arbitrary code or grants filesystem access.", input: toolInput(Schema.Struct({ action: Schema.Literals(["status", "classify", "message"]), section: Schema.optionalKey(text), id: Schema.optionalKey(text), offset: Schema.optionalKey(Schema.Number), limit: Schema.optionalKey(Schema.Number), expectedSHA256: Schema.optionalKey(text), source: Schema.optionalKey(text), effect: Schema.optionalKey(Schema.Literals(["conversation", "correction"])), affected: Schema.optionalKey(strings), to: Schema.optionalKey(text), text: Schema.optionalKey(text) })), options: { namespace: "rings", codemode: false, permission: "read" }, execute: (i, c) => asToolError(Effect.gen(function* () {
        const w = yield* current(c.sessionID);
        if (i.action === "status") return { content: JSON.stringify(boundedStatus(publicState(w), i)) };
        let next: Workflow;
        if (i.action === "classify") {
          if (!i.source || !i.effect) throw new Error("Classification requires source and effect");
          next = yield* sync(() => engine.classifyHuman(w.id, c.sessionID, op(c), i.source!, i.effect!, [...i.affected ?? []]));
          yield* cancel(w.id);
        } else {
          if (!i.to || !i.text) throw new Error("Message requires to and text");
          next = yield* sync(() => engine.message(w.id, c.sessionID, op(c), i.to!, i.text!));
        }
        if (next.state === "stopped") return { content: JSON.stringify(publicState(next)) };
        return yield* after(next, c);
      })) });
      editor.add({ name: "goal_requirement", description: "GM adds a stable requirement derived from the original human objective. Cannot remove/weaken existing requirements. Root objective remains required. A prescribed checker that must PASS is a behavior gate; accurately running/explaining a checker is assessment, even when it fails. Evaluation/report completion never substitutes for required product behavior.", input: toolInput(requirementInput), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(engine.goalRequirement(w.id, c.sessionID, op(c), { ...i, dependencies: [...i.dependencies] }), c); })) });
      editor.add({ name: "goal_candidate", description: "GM declares the exact candidate identity and successor rationale. Preserve previous candidates/failures. Final acceptance must name this candidate, never a replacement status report.", input: toolInput(Schema.Struct({ identity: text, rationale: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(engine.goalCandidate(w.id, c.sessionID, op(c), i.identity, i.rationale), c); })) });
      editor.add({ name: "goal_recovery", description: "GM begins a bounded defect/measurement/setup recovery episode or finishes it with fresh evidence and an explained progress judgment. Finish needs fresh evidence with claims for the episode requirement/version/declared current candidate; progress=true also needs its required purpose. Honest nonprogress may use its actual assessment/report purpose, never as behavior success. Component evidence without claims and stale-candidate claims cannot finish it. resolves matches the negative observation purpose, including supplemental observations, and permits registered successor candidates; assessment/report claims cannot resolve behavior failures. After component acceptance, make a fresh permitted requirement-bound observation, explicitly resolving its exact negative IDs on a repaired pass, then finish the same episode. A known validation refusal is not an unknown effect or a new recovery. Three episodes per requirement, twelve total by default; repeated nonprogress requires accepted Wizard diagnosis. Never replay unknown operations or change criteria to pass.", input: toolInput(Schema.Struct({ action: Schema.Literals(["begin", "finish"]), episode: Schema.optionalKey(text), requirement: Schema.optionalKey(text), classification: Schema.optionalKey(Schema.Literals(["defect", "measurement", "setup"])), hypothesis: Schema.optionalKey(text), change: Schema.optionalKey(text), expected: Schema.optionalKey(text), evidence: Schema.optionalKey(strings), progress: Schema.optionalKey(Schema.Boolean), rationale: Schema.optionalKey(text) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(engine.goalRecovery(w.id, c.sessionID, op(c), { ...i, evidence: i.evidence ? [...i.evidence] : undefined }), c); })) });
      editor.add({ name: "goal_wait", description: "Record a precise human/external/authorization/unknown wait for one requirement; independent requirements may continue. Wake needs fresh evidence of the recorded condition; human gates require a native receipt. Unknown effects need human reconciliation, never retry.", input: toolInput(Schema.Struct({ action: Schema.Literals(["wait", "wake"]), requirement: text, kind: Schema.optionalKey(Schema.Literals(["human", "external", "authorization", "unknown"])), owner: Schema.optionalKey(text), condition: Schema.optionalKey(text), decision: Schema.optionalKey(decisionRef), reason: text, evidence: Schema.optionalKey(strings) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(engine.goalWait(w.id, c.sessionID, op(c), { ...i, evidence: i.evidence ? [...i.evidence] : undefined }), c); })) });
      editor.add({ name: "decision_open", description: "GM registers one stable decision key, authority and protected artifact paths. Reuse existing decisions; ordinary judgment belongs to GM, unresolved delegated disputes to Wizards, human questions only for genuinely reserved choices.", input: toolInput(decisionInput), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () {
        const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.decisionOpen(w.id, c.sessionID, op(c), { ...i, paths: [...i.paths], options: [...i.options] })), c);
      })) });
      editor.add({ name: "decision_resolve", description: "GM settles a delegated decision with a rationale. Wizard-owned decisions require an accepted investigation and disposition. Human-owned decisions require the native Ash question receipt, never participant prose.", input: toolInput(Schema.Struct({ decision: text, version: Schema.Number, answer: text, rationale: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.decisionResolve(w.id, c.sessionID, op(c), i.decision, i.version, i.answer, i.rationale)), c); })) });
      editor.add({ name: "decision_reopen", description: "GM reopens a resolved decision only for new evidence or a changed requirement. Invalidates dependent work, not unrelated checks. Pending/unknown questions must first be reconciled.", input: toolInput(Schema.Struct({ decision: text, version: Schema.Number, reason: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.decisionReopen(w.id, c.sessionID, op(c), i.decision, i.version, i.reason)), c); })) });
      editor.add({ name: "investigate", description: "GM registers a concrete execution ambiguity or disagreement for a fresh Wizard. kind=dispute requires a real non-author response; kind=investigation must not fabricate an opposing advocate. Returns the exact concern ID for assign(role=wizard).", input: toolInput(Schema.Struct({ property: text, claim: text, evidence: strings, resolution: text, reopen: text, kind: Schema.Literals(["investigation", "dispute"]), decision: Schema.optionalKey(decisionRef) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.investigate(w.id, c.sessionID, op(c), { ...i, evidence: [...i.evidence] })), c); })) });
      editor.add({ name: "supersede", description: "Replace an unsuccessful owned assignment after verified native quiescence. Preserve its failure; its obligation is satisfied only when its replacement is accepted. Never silently drop an outcome.", input: toolInput(Schema.Struct({ assignment: text, replacement: text, rationale: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); yield* quiescent(w, i.assignment); return yield* after(yield* sync(() => engine.supersede(w.id, c.sessionID, op(c), i.assignment, i.replacement, i.rationale)), c); })) });
      editor.add({ name: "decision_ask", description: "Only original Ash: ask the one already registered human-owned decision/version. Native answers are stored automatically. Do not retry pending or unknown questions; inspect/reconcile their receipt. GM stays available for independent work.", input: toolInput(Schema.Struct({ decision: text, version: Schema.Number })), options: { namespace: "rings", codemode: false }, execute: (i, c) => { let ownsQuestion = false; return asToolError(Effect.gen(function* () {
        const w = yield* current(c.sessionID);
        const origin = { sessionID: c.sessionID, messageID: c.messageID, callID: c.id };
        const native = (yield* ctx.tool.list()).find(t => t.id === "question");
        if (!native) throw new Error("Native question executor unavailable; no dialog or intent was created");
        const claim = yield* sync(() => engine.questionClaim(w.id, c.sessionID, op(c, ":intent"), i.decision, i.version, origin));
        if (!claim.applied) throw new Error("Native question intent was already claimed; inspect its receipt, never replay");
        ownsQuestion = true;
        const input = questionInput(decisionVersion(store.get(w.id)!, i.decision, i.version));
        // As with native subagent admission, call its registered executor with
        // the real caller. Its own native permission and modal checks still run.
        const result = yield* native.execute(input, c);
        const receipt = yield* sync(() => answerReceipt(origin, input, result.output ?? result.metadata));
        // Persist native progress first, so interruption before the council
        // transaction still leaves a recoverable answer outside this store.
        yield* c.progress({ ringsDecisionAnswer: receipt });
        const settled = yield* sync(() => engine.questionSettle(w.id, c.sessionID, op(c, ":answer"), i.decision, i.version, receipt));
        if (settled.state === "active") yield* drain(w.id);
        return { content: JSON.stringify({ decision: i.decision, version: i.version, resolution: decisionVersion(settled, i.decision, i.version) }), metadata: { ringsDecisionAnswer: receipt } };
      }).pipe(Effect.onExit(exit => exit._tag === "Failure" ? sync(() => {
        if (!ownsQuestion) return;
        const w = store.forSession(c.sessionID); if (!w?.coordination) return;
        const v = decisionVersion(w, i.decision, i.version);
        if (v.status === "asking") store.change(w.id, op(c, ":terminal-question"), s => {
          const status = questionFailureStatus(Cause.squash(exit.cause));
          decisionVersion(s!, i.decision, i.version).status = status;
          if (s!.state === "active") queueNativeNotice(s!, "gm", "decision-question-ended", `Decision ${i.decision}@${i.version}: ${status}. Inspect its native receipt; do not ask again or infer an answer.`, op(c, ":terminal-question"));
          return s!;
        });
      }).pipe(Effect.catch(() => Effect.void)) : Effect.void))); } });
      editor.add({ name: "start", description: "Start one council for the current human objective. Only Ash-nazg can call this tool.", input: toolInput(Schema.Struct({ interpretation: text, constraints: Schema.String, acceptance: text, kind: Schema.optionalKey(Schema.Literals(["delivery", "assessment"])) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (input, c) => asToolError(Effect.gen(function* () {
        if (c.agent !== primaryAgent) throw new Error("Only the human-facing Ash-nazg can start a workflow");
        const root = yield* ctx.session.get({ sessionID: c.sessionID });
        if (root.metadata?.ringsControl) throw new Error("Legacy Rings session. Preserve its history and start a fresh Ash-nazg session.");
        const messages = yield* ctx.session.context({ sessionID: c.sessionID });
        const activation = yield* captureNativeGoal(c.sessionID);
        const source = activation ? { id: `native-goal:${activation.id}`, text: activation.objective } : [...messages].reverse().find(m => m.type === "user");
        if (!source) throw new Error("A source human objective or verified native goal is required");
        const sourceText = source.text;
        const prior = ctx.storage ? yield* ctx.storage.get(retainedContextKey(c.sessionID)) : undefined;
        const references = prior !== undefined ? yield* retainedReferences(c.sessionID, messages) : messages.filter(m => m.type === "assistant" && m.content.some(p => p.type === "text" && p.text.includes("/goal "))).slice(-1).flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "text").map(p => ({ source: m.id, text: p.text, sha256: createHash("sha256").update(p.text).digest("hex") })) : []);
        const w = yield* sync(() => engine.start(c.sessionID, root.location.directory, { source: source.id, text: sourceText, ...input, references }, op(c)));
        yield* ctx.session.update({ sessionID: c.sessionID, metadata: { ...root.metadata, rings: metadata(w, "ash") } });
        return yield* after(w, c);
      })) });
      editor.add({ name: "human_input", description: "Classify pending original human input. Corrections preserve its source text and invalidate affected assignments. Use affected=[*] when impact is not bounded.", input: toolInput(Schema.Struct({ source: text, effect: Schema.Literals(["conversation", "correction"]), affected: strings })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () {
        const w = yield* current(c.sessionID);
        const next = yield* sync(() => engine.classifyHuman(w.id, c.sessionID, op(c), i.source, i.effect, [...i.affected]));
        yield* cancel(w.id); return yield* after(next, c);
      })) });
      editor.add({ name: "status", description: "Read workflow records. Large status is explicitly incomplete; retrieve exact section/id/offset/limit pages through this tool, not filesystem caches. Never resumes or dispatches.", input: toolInput(Schema.Struct({ section: Schema.optionalKey(text), id: Schema.optionalKey(text), offset: Schema.optionalKey(Schema.Number), limit: Schema.optionalKey(Schema.Number), expectedSHA256: Schema.optionalKey(text) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return { content: JSON.stringify(boundedStatus(publicState(w), i)) }; })) });
      editor.add({ name: "continue", description: "Run safe pending native dispatches owned by this registered parent after explicit human resume. Never retries uncertain starts.", input: toolInput(Schema.Struct({})), options: { namespace: "rings", codemode: true, pinned: true }, execute: (_, c) => asToolError(Effect.gen(function* () {
        const w = yield* current(c.sessionID);
        if (w.state !== "active" || !noPending(w)) throw new Error("Continuation requires active workflow and classified human input");
        engine.actor(w, c.sessionID);
        if (!Object.values(w.dispatches).some(d => d.state === "pending" && w.actors[d.parent]?.sessionID === c.sessionID)) return { content: "No safe pending dispatch belongs to this parent. Unknown native starts require human reconciliation." };
        return yield* after(w, c);
      })) });
      editor.add({ name: "plan", description: "Create all Three review opportunities for a plan, material change, or integrated acceptance.", input: toolInput(Schema.Struct({ milestone: Schema.Literals(["plan", "change", "acceptance"]), artifact: artifactKey, question: text, decisions: decisionRefsInput })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.plan(w.id, c.sessionID, op(c), i.milestone, i.artifact, i.question, i.decisions ? [...i.decisions] : undefined)), c); })) });
      editor.add({ name: "message", description: "Send an attributed message. Most participants address gm; the Game Master can address all actors.", input: toolInput(Schema.Struct({ to: text, text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.message(w.id, c.sessionID, op(c), i.to, i.text)), c); })) });
      // Optional for ordinary worker/owner assignments; a Wizard needs an exact concern reference.
      editor.add({ name: "assign", description: "Assign bounded work. Declare decisions for conceptual dependencies; protected write paths infer references too. Use an empty decision list only for independent work. Native permission and depth checks apply.", input: toolInput(Schema.Struct({ role: Schema.Literals(["owner", "worker", "wizard"]), objective: text, boundaries: text, acceptance: text, dependencies: strings, writes: strings, requirements: Schema.optionalKey(strings), decisions: decisionRefsInput, dispute: Schema.optionalKey(text.annotate({ description: "For a Wizard, the EXACT existing concern ID (concern-...) from rings.status/the review record. Never the question, claim, or descriptive prose. The concern must remain unresolved and have a direct response attempt." })) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.assign(w.id, c.sessionID, op(c), { ...i, requirements: i.requirements ? [...i.requirements] : undefined, decisions: i.decisions ? [...i.decisions] : undefined, dependencies: [...i.dependencies], writes: [...i.writes] })), c); })) });
      editor.add({ name: "evidence", description: "Record an observed check. This is evidence reported by an actor, not independent acceptance.", input: toolInput(Schema.Struct({ artifact: text.annotate({ description: "Source path or description of the checked artifact." }), identity: artifactKey, method: text, result: Schema.Literals(["pass", "fail", "unverified"]), behavior: text, limits: Schema.String, claims: goalClaimsInput })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); const next = yield* sync(() => engine.evidence(w.id, c.sessionID, op(c), { ...i, claims: i.claims ? i.claims.map(x => ({ ...x, resolves: x.resolves ? [...x.resolves] : undefined })) : undefined })); return { content: JSON.stringify({ evidenceID: `evidence-${stable(op(c))}`, workflow: next.id }) }; })) });
      editor.add({ name: "result", description: "Report an assigned outcome with current passing evidence IDs for acceptance. Preserve baseline failure IDs in report text, not in the acceptance evidence selection. This does not accept the outcome.", input: toolInput(Schema.Struct({ assignment: text, report: text, evidence: strings })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.result(w.id, c.sessionID, op(c), i.assignment, i.report, [...i.evidence])), c); })) });
      editor.add({ name: "accept_assignment", description: "Accept an owned reported assignment only after native reporter/descendant quiescence and passing current evidence.", input: toolInput(Schema.Struct({ assignment: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () {
        const initial = yield* current(c.sessionID);
        const initialTask = initial.assignments[i.assignment];
        if (!initialTask) throw new Error("Assignment missing");
        const initialActors = new Set([initialTask.actor]);
        for (let size = -1; size !== initialActors.size;) { size = initialActors.size; for (const a of Object.values(initial.actors)) if (initialActors.has(a.parent)) initialActors.add(a.id); }
        const initialSessions = new Set([...Object.values(initial.actors).filter(a => initialActors.has(a.id)).flatMap(a => a.sessionID ? [a.sessionID] : []),
          ...Object.values(initial.dispatches).filter(d => initialActors.has(d.actor)).flatMap(d => [...(d.observedSessions ?? []), ...(d.sessionID ? [d.sessionID] : [])])]);
        yield* reconcileExecutionActivity(initial.id, () => true, initialSessions);
        const w = yield* current(c.sessionID); const task = w.assignments[i.assignment];
        if (!task) throw new Error("Assignment missing");
        const ownedActors = new Set([task.actor]);
        for (let size = -1; size !== ownedActors.size;) { size = ownedActors.size; for (const a of Object.values(w.actors)) if (ownedActors.has(a.parent)) ownedActors.add(a.id); }
        const dispatches = Object.values(w.dispatches).filter(d => ownedActors.has(d.actor));
        if (dispatches.some(d => ["pending", "starting", "uncertain"].includes(d.state))) throw new Error("Reporter native admission remains pending or uncertain; reconcile it before releasing writes");
        const sessions = new Set([...Object.values(w.actors).filter(a => ownedActors.has(a.id)).flatMap(a => a.sessionID ? [a.sessionID] : []), ...dispatches.flatMap(d => [...(d.observedSessions ?? []), ...(d.sessionID ? [d.sessionID] : [])])]);
        if ([...sessions].some(sid => w.cancellations[sid] && w.cancellations[sid] !== "confirmed")) throw new Error("Reporter or discovered child cancellation remains unconfirmed");
        if (!sessions.size || Object.values(w.background).some(b => sessions.has(b.sessionID))) throw new Error("Reporter/owned background remains active or unconfirmed; yield and retry after native idle");
        for (const sid of sessions) {
          if (!(yield* nativeIdleProof(() => ctx.session.get({ sessionID: Session.ID.make(sid) }), () => ctx.session.wait({ sessionID: Session.ID.make(sid) }), DateTime.toEpochMillis))) throw new Error("Reporter or owned descendant is still natively busy; yield and retry after idle");
        }
        if (store.get(w.id)!.sequence !== w.sequence) throw new Error("Workflow changed during reporter quiescence inspection; retry");
        return yield* after(engine.acceptAssignment(w.id, c.sessionID, op(c), i.assignment), c);
      })) });
      editor.add({ name: "rework", description: "Request repair in the same current assignment and actor session.", input: toolInput(Schema.Struct({ assignment: text, text, writes: Schema.optionalKey(strings), decisions: decisionRefsInput })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); yield* quiescent(w, i.assignment); return yield* after(yield* sync(() => engine.rework(w.id, c.sessionID, op(c), i.assignment, i.text, { writes: i.writes ? [...i.writes] : undefined, decisions: i.decisions ? [...i.decisions] : undefined })), c); })) });
      const concern = Schema.Struct({ property: text, claim: text, evidence: strings.annotate({ description: "Exact EXISTING evidence IDs returned by rings.evidence, not file paths, line citations, or invented IDs. Put ordinary source citations in response/claim. If an ID is needed, perform and record the actual check first under existing permissions; do not coerce references, auto-empty evidence, or suppress true concerns." }), resolution: text, reopen: text });
      editor.add({ name: "review_result", description: "Answer your review opportunity. A concern, supported endorsement, or scoped no-concern response is valid.", input: toolInput(Schema.Struct({ review: text, response: text, concern: Schema.optionalKey(concern) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.reviewResult(w.id, c.sessionID, op(c), i.review, i.response, i.concern ? { ...i.concern, evidence: [...i.concern.evidence] } : undefined)), c); })) });
      editor.add({ name: "concern_response", description: "Respond to a concern. A disposed proposal requires its exact current proposal version. Success already notifies GM; do not duplicate an unchanged response with rings.message. New material facts, questions, or blockers may need a further message. A real advocate response is still required before a Wizard investigation.", input: toolInput(Schema.Struct({ concern: text, text, reopen: Schema.Boolean, proposal: Schema.optionalKey(Schema.Number) })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.respond(w.id, c.sessionID, op(c), i.concern, i.text, i.reopen, i.proposal)), c); })) });
      editor.add({ name: "disposition", description: "Record a reasoned concern disposition and notify its author. This does not grant new permissions.", input: toolInput(Schema.Struct({ concern: text, disposition: Schema.Literals(["evidence", "change", "tradeoff", "superseded"]), rationale: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const w = yield* current(c.sessionID); return yield* after(yield* sync(() => engine.dispose(w.id, c.sessionID, op(c), i.concern, i.disposition, i.rationale)), c); })) });
      editor.add({ name: "accept", description: "Accept the integrated artifact after current evidence, outcome acceptance, and all Three review opportunities.", input: toolInput(Schema.Struct({ artifact: artifactKey, evidence: strings, summary: text })), options: { namespace: "rings", codemode: true, pinned: true }, execute: (i, c) => asToolError(Effect.gen(function* () { const initial = yield* current(c.sessionID);
        // Drain before taking the acceptance admission lock. Never hold it across
        // the subsequent native-model wake performed by after().
        yield* drain(initial.id);
        let accepted: Workflow | undefined;
        yield* admissions.run(initial.id, owned => Effect.gen(function* () {
        yield* reconcileExecutionActivity(initial.id, owned);
        const w = store.get(initial.id)!; const sequence = w.sequence;
        if (Object.keys(w.background).length) throw new Error("Native admission or background work remains unconfirmed");
        for (const actor of Object.values(w.actors)) {
          if (!actor.sessionID || actor.sessionID === c.sessionID || actor.sessionID === w.root) continue;
          const sid = Session.ID.make(actor.sessionID);
          if (!(yield* nativeIdleProof(() => ctx.session.get({ sessionID: sid }), () => ctx.session.wait({ sessionID: sid }), DateTime.toEpochMillis))) throw new Error(`Actor ${actor.id} still has native work in progress`);
        }
        // No await between the fence/CAS check and the acceptance transaction.
        if (!owned() || store.get(w.id)!.sequence !== sequence) throw new Error("Workflow changed during native quiescence inspection; retry after reconciliation");
        accepted = engine.accept(w.id, c.sessionID, op(c), i.artifact, [...i.evidence], i.summary);
        }));
        if (!accepted) throw new Error("Workflow admission is busy; retry acceptance");
        return yield* after(accepted, c); })) });
    });
    // Inspect stopped/closed human commands under the same admission fence as
    // native acceptance. Release our lease before the synchronous final check:
    // writer-epoch upgrade intentionally refuses every outstanding lease.
    const guardedHumanChange = <A>(w: Workflow, sessionID: string, apply: () => A) => Effect.gen(function* () {
      const checked = yield* admissions.run(w.id, owned => Effect.gen(function* () {
        const sessions = yield* sync(() => {
          const state = store.get(w.id);
          if (!state || state.sequence !== w.sequence) throw new Error("Workflow changed before native quiescence inspection; inspect before retrying");
          if (state.root !== sessionID || !["stopped", "closed"].includes(state.state)) throw new Error("Native recovery belongs to the original human in a stopped or closed council");
          if (Object.keys(state.background).length || Object.values(state.cancellations).some(s => s !== "confirmed") ||
            Object.values(state.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state)) ||
            Object.values(state.messages).some(m => m.state === "sending")) throw new Error("Reconcile outstanding native effects before human recovery");
          return new Set([...Object.values(state.actors).flatMap(a => a.sessionID ? [a.sessionID] : []),
            ...Object.values(state.dispatches).flatMap(d => [...(d.observedSessions ?? []), ...(d.sessionID ? [d.sessionID] : [])]),
            ...Object.keys(state.cancellations)]);
        });
        for (const session of sessions) {
          if (session === sessionID) continue; // The original human command is executing.
          const sid = Session.ID.make(session);
          if (!(yield* nativeIdleProof(() => ctx.session.get({ sessionID: sid }), () => ctx.session.wait({ sessionID: sid }), DateTime.toEpochMillis)))
            return yield* Effect.fail(new Error("Managed native actor remains busy or has a newer execution; no recovery performed"));
        }
        return yield* sync(() => {
          if (!owned() || store.get(w.id)?.sequence !== w.sequence) throw new Error("Workflow or native admission changed during quiescence inspection; inspect before retrying");
          return true;
        });
      }));
      if (checked !== true) return yield* Effect.fail(new Error("Native admission is busy; inspect before retrying human recovery"));
      return yield* sync(() => {
        // No await between the released-lease/snapshot fence and the transaction.
        if (store.leased(w.id, Date.now()) || store.get(w.id)?.sequence !== w.sequence) throw new Error("Workflow or native admission changed after quiescence inspection; no recovery performed");
        return apply();
      });
    });
    const doctorReport = (sessionID?: Session.ID) => Effect.gen(function* () {
      const issues: string[] = []; const agents = (yield* ctx.agent.list({ location: ctx.location })).data;
      const validation = nativeValidation(ctx.app.version);
      if (validation.issue) issues.push(validation.issue);
      if (store.writerEpoch() !== 2) issues.push("Store writer epoch upgrade required after every council is stopped/closed, native effects are reconciled, and the old plugin scope is finalized. No automatic migration is performed.");
      try { store.assertResources(); } catch (error) { issues.push(String(error)); }
      let storage: ReturnType<Store["resources"]> | { blocked: boolean; reason: string };
      try { storage = store.resources(); } catch (error) { storage = { blocked: true, reason: String(error) }; issues.push(String(error)); }
      try {
        const stored = store.list();
        const active = stored.filter(w => w.state === "active");
        if (active.length && storage?.blocked) issues.push(`Resource-clear requires Stop for: ${active.map(w => `${w.id} (owning root ${w.root})`).join(", ")}`);
        const upgrades = stored.filter(w => w.state !== "closed" && (!w.coordination || !w.goal));
        if (upgrades.length) issues.push(`Existing council contracts require explicit stopped upgrade: ${upgrades.map(w => w.id).join(", ")}`);
      } catch { issues.push("Cannot enumerate all resource-clear blockers; preserve the store and inspect its indexed records."); }
      const native = (yield* ctx.tool.list()).find(t => t.id === "subagent");
      if (!native || typeof native.execute !== "function") issues.push("Native subagent executor shape is unavailable/unsupported");
      for (const id of roleAgents) if (!agents.find(a => a.id === id)?.model) issues.push(`Explicit model missing: ${id}`);
      let w: Workflow | undefined; let workflowUnavailable = false;
      if (sessionID) {
        try { w = store.forSession(sessionID); }
        catch { workflowUnavailable = true; issues.push("The indexed workflow record is unreadable or invalid. History is preserved; managed execution remains blocked."); }
        const session = yield* ctx.session.get({ sessionID });
        if (w && initializationBlocked.has(w.id)) issues.push("Native status receipt initialization failed. Repair its store error before a controlled plugin reload; do not reset or replay.");
        if (session.metadata?.ringsControl) issues.push("Legacy session is read-only. Start fresh.");
      }
      if (w && !w.coordination) issues.push("Existing council needs stopped /rings-upgrade; its history is preserved");
      if (w && Object.keys(w.background).length) issues.push("Background work remains active or unconfirmed");
      if (w) for (const [sid, state] of Object.entries(w.cancellations)) if (state !== "confirmed") {
        const retry = cancellationRetries.get(`${w.id}:${sid}`);
        issues.push(`Cancellation ${sid}: ${state}${retry ? `; ${retry.attempts}/8 automatic attempts; ${retry.attempts >= 8 ? "automatic retries paused; wait for relevant native evidence or use explicit reconciliation" : `next inspection not before ${new Date(retry.next).toISOString()}`}` : ""}`);
      }
      if (scheduler.lastError) issues.push(`Scheduler: ${scheduler.lastError}`);
      if (w?.rootStatus?.problem) issues.push(`Read-only status receipt: ${w.rootStatus.problem}`);
      if (w) for (const d of Object.values(w.dispatches)) if (["uncertain", "failed", "pending"].includes(d.state)) issues.push(`${d.id}: ${d.state} ${d.error ?? ""}`);
      return `## Rings Doctor: ${issues.length ? "ISSUES" : "OK"}\nRelease: ${RELEASE}\nSchema: ${SCHEMA} (current only); decisions contract: ${w?.coordination?.version ?? "upgrade-required/not-started"}\nStore writer epoch: ${store.writerEpoch()}\nOpenCode: ${ctx.app.version}\nNative validation: ${validation.note}\nLoaded package: ${import.meta.url}\nStorage: ${JSON.stringify(storage ?? { scope: "memory" })}\nStore: ${path}\nGoal status: ${w ? JSON.stringify(goalSummary(w)) : "not started"}\nWorkflow: ${w?.id ?? (workflowUnavailable ? "unavailable; indexed record invalid" : "not started")}\nScheduler last successful tick: ${scheduler.lastSuccessfulTick || "not yet"}; failures: ${scheduler.failures}\n${issues.map(i => "- " + i).join("\n")}\nConfiguration checks do not prove model judgment or runtime depth.`;
    });
    yield* ctx.rpc.register(Council, {
      council: input => Effect.gen(function* () {
        const { sessionID } = input as { sessionID: string };
        return { text: council(yield* readableCurrent(sessionID)) };
      }).pipe(Effect.orDie),
      doctor: input => Effect.gen(function* () {
        const { sessionID } = input as { sessionID?: string };
        return { text: yield* doctorReport(sessionID ? Session.ID.make(sessionID) : undefined) };
      }).pipe(Effect.orDie),
    });
    yield* ctx.command.transform(nativeEditor => {
      // Wrap every human command, not only storage recovery. Receipts live in
      // native session metadata, outside the possibly unavailable Rings store.
      const editor = outcomeEditor(ctx.session, nativeEditor);
      editor.add({ name: "rings-upgrade", description: "Explicit stopped original-root upgrade to the additive decisions contract; verifies retained history without deleting or rewriting it. Never resumes.", execute: ({ sessionID }) => Effect.gen(function* () {
        const w = yield* current(sessionID);
        if (w.root !== sessionID || w.state !== "stopped") throw new Error("Stop the original workflow before upgrade");
        yield* guardedHumanChange(w, sessionID, () => {
          store.upgradeWriterEpoch();
          return engine.upgradeCoordination(w.id, sessionID, `human-upgrade:${randomUUID()}`);
        });
        return "Decision contract upgraded; original history and identities preserved. Workflow remains stopped.";
      }) });
      editor.add({ name: "rings-recover", description: "Human-only additive continuation of a prematurely closed original council. Preserves closure/history/actors/decisions, restores unfinished original objective, leaves stopped. Does not approve, execute or resume. Provide a reason.", execute: ({ sessionID, prompt }) => Effect.gen(function* () {
        const w = yield* current(sessionID);
        if (w.root !== sessionID) throw new Error("Recovery belongs to original human root");
        if (w.state === "stopped" && w.goal?.closures.length) return "This council already has a stopped recovery continuation; inspect it. No execution resumed.";
        if (w.state !== "closed") throw new Error("Recover only a prematurely closed council");
        yield* guardedHumanChange(w, sessionID, () => {
          if (!isDeepStrictEqual(store.replay(w.id), w)) throw new Error("Retained history does not match projection");
          store.upgradeWriterEpoch();
          return engine.recoverClosed(w.id, sessionID, `human-recover:${w.id}:${w.acceptedArtifact}`, prompt.text);
        });
        return "Original council has an additive recovery continuation. Prior closure is historical, original objective/criterion/actors remain. Workflow stays stopped; inspect requirements before explicit /rings-resume.";
      }) });
      editor.add({ name: "rings-goal-policy", description: "Original human in a stopped council sets finite recovery limits. JSON {perRequirement,total,nonprogress,reason}. Does not reset attempts or resume.", execute: ({ sessionID, prompt }) => Effect.gen(function* () {
        const w = yield* current(sessionID); const i = JSON.parse(prompt.text);
        yield* sync(() => engine.goalPolicy(w.id, sessionID, `human-goal-policy:${randomUUID()}`, { perRequirement: i.perRequirement, total: i.total, nonprogress: i.nonprogress }, i.reason));
        return "Recovery policy recorded; episode history and Stop preserved.";
      }) });
      editor.add({ name: "rings-goal-amend", description: "Original human in a stopped council explicitly changes one requirement. JSON {requirement,text,criterion,required}. Preserves old event history; never resumes.", execute: ({ sessionID, prompt }) => Effect.gen(function* () {
        const w = yield* current(sessionID); const i = JSON.parse(prompt.text);
        yield* sync(() => engine.goalAmend(w.id, sessionID, `human-goal-amend:${randomUUID()}`, i.requirement, { text: i.text, criterion: i.criterion, required: i.required }, prompt.text));
        return "Explicit human requirement amendment recorded; Stop preserved. Reconcile affected work before resume.";
      }) });
      editor.add({ name: "rings-goal-reconcile", description: "Original human clears one unknown-effect goal wait only after native reconciliation and verified quiescence. JSON {requirement,reason}. Never replays or resumes.", execute: ({ sessionID, prompt }) => Effect.gen(function* () {
        const w = yield* current(sessionID); const i = JSON.parse(prompt.text);
        yield* guardedHumanChange(w, sessionID, () => engine.goalReconcileWait(w.id, sessionID, `human-goal-reconcile:${randomUUID()}`, i.requirement, i.reason));
        return "Unknown-effect wait reconciled at explicit human boundary. No operation replayed; workflow remains stopped.";
      }) });
      editor.add({ name: "rings-decision-import", description: "Original stopped root imports one exact native question receipt without asking again. JSON {key,message,call,reason,paths}. Reads native metadata, never trusts a participant summary.", execute: ({ sessionID, prompt }) => Effect.gen(function* () {
        const w = yield* current(sessionID);
        if (w.root !== sessionID || w.state !== "stopped" || !w.coordination) throw new Error("Import requires the upgraded original stopped root");
        const input = JSON.parse(prompt.text) as { key: string; message: string; call: string; reason: string; paths: string[] };
        const history = yield* ctx.session.context({ sessionID });
        const m = history.find(m => m.id === input.message);
        const part = m?.type === "assistant" ? m.content.find(p => p.type === "tool" && p.id === input.call) : undefined;
        const origin = { sessionID, messageID: input.message, callID: input.call };
        const receipt = receiptFromNativePart(part, origin);
        const nativeInput = receipt.input;
        const questions = (nativeInput as { questions?: Array<{ question: string; options: DecisionInput["options"] }> })?.questions;
        const q = questions?.length === 1 ? questions[0] : undefined;
        if (!q) throw new Error("Import requires one exact native question, not an ambiguous questionnaire");
        const id = `decision-${input.key}`;
        yield* sync(() => store.change(w.id, `human-decision-import:${input.message}:${input.call}`, state => {
          if (!state || state.state !== "stopped" || state.root !== sessionID) throw new Error("Workflow changed during import");
          const existing = state.coordination!.decisions[id];
          if (existing) {
            settleQuestion(state, id, existing.current, receipt);
            return state;
          }
          // Preserve native question wording/header exactly, including old dialogs.
          const def: DecisionInput = { key: input.key, question: q.question, options: q.options, owner: "human", reason: input.reason, paths: input.paths };
          openImportedDecision(state, def, receipt);
          return state;
        }));
        return `Imported ${id} from native ${input.message}/${input.call}; workflow remains stopped. Earlier choices remain in native history.`;
      }) });
      editor.add({ name: "rings-resource-clear", description: "Human-only removal of a verified healthy storage fence. Does not clear Stop or reconcile unknown operations.", execute: ({ sessionID }) => Effect.gen(function* () {
        const w = store.forSession(sessionID);
        const session = yield* ctx.session.get({ sessionID });
        if (w && sessionID !== w.root || roleAgents.includes(session.agent as typeof roleAgents[number])) return yield* Effect.fail(new Error("Resource recovery belongs to the human-facing session, not a managed child"));
        yield* sync(() => store.clearResources());
        for (const id of initializationDeferred) {
          yield* sync(() => store.change(id, `status-scope-recovery:${statusEpoch}`, state => { resetStatusScope(state!, statusEpoch); return state!; }));
          initializationBlocked.delete(id); initializationDeferred.delete(id);
        }
        const text = "The storage fence was explicitly cleared after a healthy resource check. Workflow Stop and uncertain native-operation fences are unchanged. No dispatch, delivery, or workflow resume was performed by this command. Native input receipts missed during the block remain unverified. Use a fresh /rings-stop ordering boundary and fresh original input before a stopped status turn; reconcile unknown operations before any explicit resume.";
        yield* ctx.session.synthetic({ sessionID, text, resume: false });
        return text;
      }) });
      editor.add({ name: "rings-council", description: "Show the current council without a model call.", execute: ({ sessionID }) => Effect.gen(function* () { const w = yield* readableCurrent(sessionID); const session = yield* ctx.session.get({ sessionID }); yield* ctx.session.update({ sessionID, metadata: { ...session.metadata, ringsCouncil: council(w) } }); return council(w); }) });
      editor.add({ name: "rings-stop", description: "Stop this workflow and all managed descendants, including while Ash-nazg is idle.", execute: ({ sessionID }) => Effect.gen(function* () { const w = yield* readableCurrent(sessionID); yield* stopNative(w.id, `human-stop:${randomUUID()}`); }).pipe(Effect.asVoid) });
      editor.add({ name: "rings-resume", description: "Human authorization to resume a stopped workflow after reconciliation.", execute: ({ sessionID }) => Effect.gen(function* () {
        const w = yield* current(sessionID); if (sessionID !== w.root) return yield* Effect.fail(new Error("Resume belongs to the original human-facing session"));
        const source = randomUUID();
        const resumed = yield* sync(() => engine.resume(w.id, source));
        if (!resumed.actors.gm?.sessionID) yield* change(w.id, `resume-parent-notice:${source}`, state => {
          queueNativeNotice(state, "ash", "parent-continuation", "Human authorized Rings resume. Invoke rings.continue in this original Ash session to admit the pending Game Master through the native permission/depth executor. Uncertain starts must never be replayed.", `resume-parent:${source}`);
        });
        yield* drain(w.id);
      }).pipe(Effect.asVoid) });
      editor.add({ name: "rings-reconcile", description: 'Human-only reconciliation after Stop. JSON {dispatch,session,action:"attach"|"terminate"} or {message,action:"delivery"}. Abandoned admissions need a completed originating parent receipt; deliveries need exact native ID/payload receipt. Unknown remains blocked.', execute: ({ sessionID, prompt }) => Effect.gen(function* () {
        const w = yield* current(sessionID);
        if (sessionID !== w.root || w.state !== "stopped") return yield* Effect.fail(new Error("Stop first. Reconciliation belongs to the original human in a stopped workflow"));
        const input: unknown = yield* sync(() => JSON.parse(prompt.text));
        if (!input || typeof input !== "object") return yield* Effect.fail(new Error("Expected reconciliation JSON"));
        const { dispatch: dispatchID, session: sid, action, message: messageID } = input as Record<string, unknown>;
        if (action === "delivery") {
          if (typeof messageID !== "string") return yield* Effect.fail(new Error("Delivery reconciliation requires message"));
          const m = w.messages[messageID]; const target = m && w.actors[m.to]?.sessionID;
          if (!m || !target || !["sending", "cancelled", "delivered"].includes(m.state)) return yield* Effect.fail(new Error("No reconcilable native delivery"));
          if (deliveryInFlight.has(m.id) || store.leased(w.id, Date.now())) return yield* Effect.fail(new Error("Delivery admission is still in flight"));
          const history = yield* ctx.session.context({ sessionID: Session.ID.make(target) });
          if (!positiveEnvelopeReceipt(history, m)) return yield* Effect.fail(new Error("No positive exact native message ID and payload receipt. Absence is not proof; delivery remains blocked."));
          const snapshot = store.get(w.id)!;
          yield* change(w.id, `human-delivery-receipt:${randomUUID()}`, s => {
            if (s.sequence !== snapshot.sequence || s.state !== "stopped" || deliveryInFlight.has(m.id) || store.leased(w.id, Date.now())) throw new Error("Workflow/admission changed during receipt inspection");
            s.messages[m.id]!.state = "delivered";
            s.messages[m.id]!.error = "Human verified native receipt after lifecycle fence; never resend or resume this delivery";
            delete s.background[admissionKey(m.id)];
            s.cancellations[target] = `pending:${randomUUID()}`;
          });
          yield* cancel(w.id);
          if (store.get(w.id)!.cancellations[target] !== "confirmed") return yield* Effect.fail(new Error("Receipt is settled, but native cancellation/idle remains unconfirmed; inspect after quiescence. Do not replay delivery."));
          return;
        }
        if (typeof dispatchID !== "string" || typeof sid !== "string" || !["attach", "terminate"].includes(String(action))) return yield* Effect.fail(new Error("Provide dispatch, session, and attach or terminate"));
        const d = w.dispatches[dispatchID]; if (!d || !["uncertain", "failed", "starting", "cancelled"].includes(d.state)) return yield* Effect.fail(new Error("Dispatch does not require reconciliation"));
        if (nativeInFlight.has(d.id) || store.leased(w.id, Date.now())) return yield* Effect.fail(new Error("Native admission is still in flight"));
        const native = yield* ctx.session.get({ sessionID: Session.ID.make(sid) });
        if (native.parentID !== w.actors[d.parent]?.sessionID || native.agent !== roleAgent(w.actors[d.actor]!.role) || native.location.directory !== w.directory) return yield* Effect.fail(new Error("Native lineage, agent, or location does not match dispatch"));
        const history = yield* ctx.session.context({ sessionID: native.id });
        const marker = `[Rings dispatch ${d.id}; actor ${d.actor}; objective ${d.revision}]`;
        const hasMarker = history.some(m => m.type === "user" && m.text.includes(marker));
        if (!hasMarker && !(d.observedSessions ?? []).includes(sid)) return yield* Effect.fail(new Error("No matching native dispatch marker or durable creation observation"));
        if (action === "attach" && !hasMarker) return yield* Effect.fail(new Error("Attach requires the admitted native dispatch marker"));
        // Even an unverifiable previous host must not hide a newly discovered,
        // positively associated child. Quarantine it before further awaits.
        observe(store, w.id, d.id, sid);
        const abandoned = w.background[admissionKey(d.id)];
        if (abandoned) {
          const parentID = w.actors[d.parent]?.sessionID;
          if (!parentID || !hasMarker) return yield* Effect.fail(new Error("Abandoned native admission lacks positive admitted-child proof"));
          const parent = yield* ctx.session.get({ sessionID: Session.ID.make(parentID) });
          const parentHistory = yield* ctx.session.context({ sessionID: Session.ID.make(parentID) });
          const origin = abandoned.kind.startsWith("native-admission:") ? abandoned.kind.slice("native-admission:".length) : undefined;
          if (busy(parent, DateTime.toEpochMillis) || !terminalParentReceipt(parentHistory, sid, marker, origin)) return yield* Effect.fail(new Error("Previous host outcome is unverifiable: require an idle parent and positive completed originating tool receipt; never infer no inflight intent from absence"));
          const snapshot = store.get(w.id)!;
          yield* change(w.id, `human-admission-receipt:${randomUUID()}`, s => {
            if (s.sequence !== snapshot.sequence || s.state !== "stopped" || nativeInFlight.has(d.id) || store.leased(w.id, Date.now())) throw new Error("Admission changed during parent receipt inspection");
            delete s.background[admissionKey(d.id)];
            for (const child of new Set([sid, ...(s.dispatches[d.id]!.observedSessions ?? [])])) s.cancellations[child] = `pending:${randomUUID()}`;
          });
        }
        // Discovery is durable above; interrupt second, confirm idle last.
        yield* change(w.id, `human-reconcile-intent:${randomUUID()}`, s => { s.cancellations[sid] = `pending:${randomUUID()}`; });
        yield* cancel(w.id);
        const idle = yield* ctx.session.get({ sessionID: native.id });
        const latest = store.get(w.id)!;
        if (busy(idle, DateTime.toEpochMillis) || latest.cancellations[sid] !== "confirmed") return yield* Effect.fail(new Error("Native termination or quiescence remains unconfirmed"));
        if ((latest.dispatches[d.id]!.observedSessions ?? []).some(other => other !== sid && latest.cancellations[other] !== "confirmed")) return yield* Effect.fail(new Error("Additional discovered native sessions remain unconfirmed"));
        yield* change(w.id, `human-reconciled:${randomUUID()}`, s => {
          if (s.sequence !== latest.sequence || s.state === "closed") throw new Error("Workflow changed during reconciliation");
          const live = s.dispatches[d.id]!;
          if (action === "attach") {
            const actor = s.actors[d.actor]!;
            if (actor.sessionID && actor.sessionID !== sid) throw new Error("Cannot replace a persistent actor identity");
            if (d.revision !== revision(s)) throw new Error("Cannot attach a superseded objective; terminate it instead");
            actor.sessionID = sid; live.sessionID = sid; live.state = "started";
          } else live.state = "cancelled";
          delete s.background[admissionKey(d.id)];
          live.error = `Explicit human ${action}; verified native lineage and quiescence. Never replay this dispatch.`;
        });
      }).pipe(Effect.asVoid) });
      editor.add({ name: "rings-correct", description: "Apply a material human correction. Text is the original source; all current work is conservatively affected.", execute: ({ sessionID, prompt }) => Effect.gen(function* () { const w = yield* current(sessionID); if (sessionID !== w.root) return yield* Effect.fail(new Error("Corrections belong to the original human-facing session")); yield* sync(() => engine.correct(w.id, `human-correct:${randomUUID()}`, `command:${sessionID}`, prompt.text)); yield* cancel(w.id); yield* drain(w.id); }).pipe(Effect.asVoid) });
      editor.add({ name: "rings-doctor", description: "Check the current contract, explicit role models, pending dispatch, and lifecycle without model calls.", execute: ({ sessionID }) => Effect.gen(function* () {
        const text = yield* doctorReport(sessionID);
        yield* ctx.session.synthetic({ sessionID, text, resume: false });
        return text;
      }) });
    });
    yield* ctx.session.hook("experimental.idle", event => Effect.gen(function* () {
      const w = store.forSession(event.sessionID);
      if (!w || w.directory !== ctx.location.directory || w.actors.gm?.sessionID !== event.sessionID ||
        initializationBlocked.has(w.id) || event.background.length) return;
      const progress = yield* sync(() => engine.ensureGoalProgress(w.id));
      if (progress) yield* drain(w.id);
    }).pipe(Effect.catchCause(cause => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.logWarning("Rings goal-progress inspection failed; no authority inferred", { error: String(cause) }))));
    // Watch durable admissions, not prompt hooks: preparation is not an exactly-once boundary.
    yield* ctx.event.subscribe({ types: ["session.agent.selected", "session.inbox.enqueued", "session.inbox.delivered", "session.inbox.cancelled", "session.execution.started", "session.execution.interrupted", "session.execution.succeeded", "session.execution.failed", "session.shell.started", "session.shell.ended"] }).pipe(Stream.runForEach(event => Effect.gen(function* () {
      if (event.type === "session.agent.selected") return yield* wakePreparedHandoff(event.data.sessionID);
      const sessionID = event.data.sessionID; const w = store.forSession(sessionID); if (!w || w.directory !== ctx.location.directory) return;
      if (initializationBlocked.has(w.id)) return;
      const cursor = { sessionID, aggregateID: event.durable?.aggregateID ?? "", sequence: event.durable?.seq ?? 0 };
      if (event.type === "session.shell.started" || event.type === "session.shell.ended") {
        yield* change(w.id, `background:${event.id}`, state => {
          if (event.type === "session.shell.started") state.background[event.data.shell.id] = { sessionID, kind: "shell" };
          else delete state.background[event.data.shell.id];
        }); return;
      }
      if (event.type === "session.execution.started") {
        yield* change(w.id, `execution-start:${event.id}`, state => {
          if (sessionID !== state.root && sessionID !== state.actors.gm?.sessionID) state.background[`execution:${sessionID}`] = { sessionID, kind: `native-execution:${event.id}` };
          if (!(sessionID === state.root && mayRunStatus(state)) && (state.cancellations[sessionID] || state.state !== "active" && sessionID !== state.root)) state.cancellations[sessionID] = `pending:${randomUUID()}`;
        });
        return;
      }
      if (event.type === "session.execution.interrupted") {
        if (event.data.reason === "user" && sessionID === w.root && ctx.storage)
          yield* ctx.storage.set(`delivery-human-stop:${sessionID}`, { at: Date.now(), event: event.id });
        const transition = yield* sync(() => store.changeApplied(w.id, `execution-ended:${event.id}`, state => { if (!state) throw new Error("Workflow missing"); delete state.background[`execution:${sessionID}`]; if (sessionID === state.root) reduceHumanNative(state, statusEpoch, { ...cursor, kind: "terminal" }); return state; }));
        if (transition.applied && event.data.reason === "user" && w.state === "active" && !w.cancellations[sessionID]) yield* stopNative(w.id, `native-stop:${event.id}`);
        else if (transition.applied && store.get(w.id)!.cancellations[sessionID] && store.get(w.id)!.cancellations[sessionID] !== "confirmed") yield* cancel(w.id, { sessions: [sessionID], rearm: true });
        return;
      }
      if (event.type === "session.execution.succeeded" || event.type === "session.execution.failed") {
        const transition = yield* sync(() => store.changeApplied(w.id, `execution-ended:${event.id}`, state => { if (!state) throw new Error("Workflow missing"); delete state.background[`execution:${sessionID}`]; if (sessionID === state.root) reduceHumanNative(state, statusEpoch, { ...cursor, kind: "terminal" }); return state; }));
        yield* sync(() => nativeOutcome(store, w.id, sessionID, event.id, event.type === "session.execution.failed" ? "failed" : "succeeded", event.type === "session.execution.failed" ? JSON.stringify({ type: event.data.error.type, message: event.data.error.message }).slice(0, 4000) : ""));
        if (transition.applied && store.get(w.id)!.cancellations[sessionID] && store.get(w.id)!.cancellations[sessionID] !== "confirmed") yield* cancel(w.id, { sessions: [sessionID], rearm: true });
        yield* drain(w.id);
        return;
      }
      if (sessionID !== w.root) return;
      if (event.type === "session.inbox.delivered" || event.type === "session.inbox.cancelled") {
        yield* changeWhen(w.id, `native-human-receipt:${event.id}`, state => reduceHumanNative(state, statusEpoch, { ...cursor, kind: event.type === "session.inbox.delivered" ? "delivered" : "cancelled", source: event.data.inboxID }));
        return;
      }
      const item = event.data.item;
      if (item.type !== "user" && item.type !== "synthetic") return;
      yield* changeWhen(w.id, `human-input:${event.data.inboxID}`, state => reduceHumanNative(state, statusEpoch, { ...cursor, kind: "enqueue", source: event.data.inboxID, item: item.type, text: item.payload.text }));
      yield* drain(w.id);
    }).pipe(Effect.catchCause(cause => {
      let blocked = false;
      try { blocked = store.resources()?.blocked ?? false; } catch { blocked = true; }
      if (blocked) { scheduler.lastError = "Resource-blocked; native event receipt is unresolved. No replay is authorized."; return Effect.void; }
      return Effect.logWarning("Rings event handling failed", { error: String(cause) });
    }))), Effect.forkIn(scope));
    // Recover uncertain native starts conservatively. Never replay a dispatch with an unknown outcome.
    for (const id of store.ids()) {
      if (initializationBlocked.has(id)) continue;
      yield* recoverIteration(Effect.gen(function* () {
        const w = yield* sync(() => store.get(id)!);
        if (w.directory !== ctx.location.directory) return;
        for (const d of Object.values(w.dispatches)) {
          if (d.state === "starting") yield* sync(() => engine.transitionDispatch(w.id, d.id, "uncertain", "Plugin reloaded during native dispatch. Inspect its registered session before replacing the assignment."));
          if (store.get(w.id)!.dispatches[d.id]!.state === "uncertain") invalidateObserved(store, w.id, d.id);
        }
        repairNotifications(w.id);
        yield* cancel(w.id); yield* drain(w.id);
      }), error => Effect.sync(() => { scheduler.lastError = `${id}: ${error}`; scheduler.failures++; }));
    }
    yield* Effect.gen(function* () {
      for (;;) {
        yield* Effect.sleep(`${Math.min(5, 1 + scheduler.failures)} seconds`);
        yield* recoverIteration(Effect.gen(function* () {
          const workflows = yield* sync(() => store.ids());
          let successful = true;
           for (const id of workflows) yield* recoverIteration(Effect.gen(function* () {
             if (initializationBlocked.has(id)) { successful = false; return; }
            const w = yield* sync(() => store.get(id)!);
            if (w.directory !== ctx.location.directory) return;
            repairNotifications(w.id);
            if (w.state === "active" && (Object.values(w.reviews).some(r => r.state === "pending" && r.due <= Date.now()) || Object.values(w.concerns).some(c => !c.acknowledged && (c.notificationDue !== undefined && c.notificationDue <= Date.now() || c.responseDue !== undefined && c.responseDue <= Date.now())))) yield* sync(() => engine.expire(w.id));
            // Closed workflows may still have a durable cancellation obligation.
             yield* reconcileExecutionActivity(w.id);
            if (w.state === "active" && noPending(w)) for (const task of Object.values(store.get(w.id)!.assignments)) {
              if (task.state !== "running") continue;
              const snapshot = store.get(w.id)!; const actor = snapshot.actors[task.actor]!;
              if (!actor.sessionID || Object.values(snapshot.dispatches).some(d => d.actor === actor.id && snapshot.background[admissionKey(d.id)])) continue;
              const native = yield* ctx.session.get({ sessionID: Session.ID.make(actor.sessionID) });
              if (native.time.idle && !busy(native, DateTime.toEpochMillis) && store.get(w.id)!.sequence === snapshot.sequence) nativeOutcome(store, w.id, actor.sessionID, `idle-check:${actor.id}:${snapshot.generation}:${task.changedAtSequence}`, "succeeded");
            }
             yield* cancel(w.id); yield* drain(w.id);
          }).pipe(Effect.timeout("10 seconds")), error => Effect.sync(() => { successful = false; scheduler.lastError = `${id}: ${error}`; scheduler.failures++; }));
          if (successful) { scheduler.lastSuccessfulTick = Date.now(); scheduler.lastError = ""; scheduler.failures = 0; }
        }), error => Effect.sync(() => { scheduler.lastError = error; scheduler.failures++; }));
      }
    }).pipe(Effect.forkIn(scope));
  }).pipe(Effect.orDie),
});
export default buildPlugin();
