import type { NativeHumanReceipt, Workflow } from "./schema.js";

/** A native event cursor is scoped to the original root, never arrival time. */
export type RootCursor = { sessionID: string; aggregateID: string; sequence: number };
export type HumanNativeEvent = RootCursor & (
  | { kind: "enqueue"; source: string; item: "user" | "synthetic"; text: string }
  | { kind: "delivered" | "cancelled"; source: string }
  | { kind: "terminal" }
);
export const stopBoundaryText = (id: string, generation: number) => `[Rings native Stop boundary ${id}; generation ${generation}; no execution requested]`;

function ledger(w: Workflow, epoch: string) {
  if (!epoch) throw new Error("Native status receipt scope is required");
  return w.rootStatus ??= { epoch, terminalSequence: 0, orphaned: {} };
}
/** New plugin scope: historical delivery is not proof of current execution.
 * Fresh native enqueue/delivery receipts can establish fresh read-only status.
 * Lost receipts remain unresolved; no absence inference or history replay. */
export function resetStatusScope(w: Workflow, epoch: string): void {
  const state = ledger(w, epoch);
  state.epoch = epoch;
  w.humanExecution = false;
  if (Object.values(w.humanInputs).some(i => i.native?.generation === w.generation && i.native.delivery !== "cancelled"))
    state.problem = "Status receipts crossed plugin reload. Require fresh original input or a positive native delivery receipt; historical flags do not resume execution.";
}
/** Called atomically with Stop, before any native await. The caller subsequently
 * admits this exact nonce through native synthetic(resume:false). Only its
 * positive enqueue event establishes the new native ordering boundary. */
export function prepareStopBoundary(w: Workflow, epoch: string, nativeID: string): void {
  const state = ledger(w, epoch);
  state.epoch = epoch; state.boundary = { nativeID, generation: w.generation };
  state.problem = "Native Stop ordering boundary is not yet confirmed.";
  w.humanExecution = false;
}
function sourceGeneration(w: Workflow, enqueued: number): number | undefined {
  if (w.generation === 0 && !w.rootStatus?.boundary) return 0;
  const boundary = w.rootStatus?.boundary;
  return boundary?.generation === w.generation && boundary.sequence !== undefined && enqueued > boundary.sequence ? w.generation : undefined;
}
/** Classification is intentionally absent from this calculation. This grants
 * only a stopped root's read-only status turn, never write/admission authority. */
export function statusEligible(w: Workflow): boolean {
  const state = w.rootStatus;
  if (!state) return false;
  return Object.values(w.humanInputs).some(input => {
    const r = input.native;
    return r?.aggregateID === w.root && !r.conflict && r.epoch === state.epoch && r.generation === w.generation
      && (r.delivery === "queued" || r.delivery === "delivered" && r.sequence > state.terminalSequence);
  });
}
function reconcileEligibility(w: Workflow): void { w.humanExecution = statusEligible(w); }

/** Only the root's trusted native event reducer calls this function. It cannot
 * manufacture an original source from a two-ID delivery or participant text.
 * Returns false on an unchanged event so maintenance does not append snapshots. */
export function reduceHumanNative(w: Workflow, epoch: string, event: HumanNativeEvent): boolean {
  if (event.sessionID !== w.root) return false;
  if (event.aggregateID !== w.root || !Number.isSafeInteger(event.sequence) || event.sequence <= 0) throw new Error("Unverified original-root native event cursor");
  if (event.kind !== "terminal" && !event.source.startsWith("msg_")) throw new Error("Invalid original-root native message identity");
  const state = ledger(w, epoch);
  if (state.epoch !== epoch) throw new Error("Native status scope changed; inspect before reducing another event");
  const before = JSON.stringify([w.humanExecution, w.humanInputs, state]);
  const diagnose = (message: string) => { state.problem = message; };
  if (event.kind === "terminal") {
    state.terminalSequence = Math.max(state.terminalSequence, event.sequence);
  } else if (event.kind === "enqueue") {
    const boundary = state.boundary;
    if (event.item === "synthetic") {
      state.nonHumanIDs = [...(state.nonHumanIDs ?? []).filter(id => id !== event.source), event.source].slice(-64);
      delete state.orphaned[event.source];
      if (boundary?.nativeID === event.source) {
        if (event.text !== stopBoundaryText(w.id, boundary.generation)) throw new Error("Native Stop boundary payload does not match its recorded intent");
        if (boundary.sequence !== undefined && boundary.sequence !== event.sequence) throw new Error("Conflicting native Stop boundary cursor");
        boundary.sequence = event.sequence;
        for (const input of Object.values(w.humanInputs)) if (input.native?.generation === undefined && input.native?.epoch === epoch)
          input.native.generation = sourceGeneration(w, input.native.enqueuedSequence);
        if (Object.values(w.humanInputs).some(input => input.native?.epoch === epoch && input.native.generation === undefined))
          diagnose("Pre-boundary original input cannot authorize this Stop generation; preserve its source for classification.");
        else delete state.problem;
      }
    } else {
      const input = w.humanInputs[event.source];
      if (input && input.text !== event.text) throw new Error("Original human source changed under a stable native ID");
      if (input?.native) {
        if (input.native.enqueuedSequence !== event.sequence) throw new Error("Original human enqueue has conflicting native cursors");
        return false;
      }
      const receipt: NativeHumanReceipt = {
        aggregateID: event.aggregateID, enqueuedSequence: event.sequence, sequence: event.sequence,
        generation: sourceGeneration(w, event.sequence), delivery: "queued", epoch,
      };
      const orphan = state.orphaned[event.source];
      if (orphan) {
        if (orphan.sequence <= event.sequence || orphan.conflict && orphan.conflict.sequence <= event.sequence) throw new Error("Native delivery/cancellation predates original input");
        receipt.delivery = orphan.delivery; receipt.sequence = orphan.sequence; receipt.epoch = orphan.epoch;
        if (orphan.conflict) receipt.conflict = { ...orphan.conflict };
        delete state.orphaned[event.source];
      }
      if (input) input.native = receipt;
      else w.humanInputs[event.source] = { text: event.text, state: "pending", native: receipt };
      if (receipt.generation === undefined) diagnose("Original input has no proved post-Stop generation. Preserve it; require the native Stop boundary or fresh original input.");
    }
  } else {
    if (state.nonHumanIDs?.includes(event.source)) return false;
    const receipt = w.humanInputs[event.source]?.native;
    if (!receipt) {
      // A receipt is not original-user provenance. Buffer only a bounded fact.
      const previous = state.orphaned[event.source];
      if (previous && previous.sequence === event.sequence && previous.delivery === event.kind) return false;
      if (previous && previous.delivery !== event.kind) {
        previous.conflict ??= { delivery: event.kind, sequence: event.sequence };
        diagnose("Conflicting orphaned native input receipts; this source is quarantined and grants no status eligibility.");
      }
      else if (!previous || previous.sequence < event.sequence) {
        if (!previous && Object.keys(state.orphaned).length >= 64) diagnose("Native input receipt buffer limit reached; reconciliation is unresolved.");
        else state.orphaned[event.source] = { ...previous, sequence: event.sequence, delivery: event.kind, epoch };
      }
    } else {
      if (event.sequence <= receipt.enqueuedSequence) throw new Error("Native delivery/cancellation predates original input");
      if (receipt.delivery !== "queued" && receipt.delivery !== event.kind) {
        receipt.conflict ??= { delivery: event.kind, sequence: event.sequence };
        diagnose(`Conflicting native input receipt for ${event.source}; delivery is not cancellation or completion.`);
      } else if (event.sequence > receipt.sequence) {
        receipt.delivery = event.kind; receipt.sequence = event.sequence; receipt.epoch = epoch;
      }
    }
  }
  reconcileEligibility(w);
  return JSON.stringify([w.humanExecution, w.humanInputs, state]) !== before;
}
