import { Effect, Schema, type Semaphore } from "effect";
import { Agent, type Plugin, type Tool } from "@opencode/plugin/effect";
import { Session } from "@opencode/schema/session";
import { Delegation, Text, validateDelegation } from "./contracts.js";
import { asToolError, authorize, output, runSession } from "./runtime.js";
import type { Workspace } from "./workspace.js";

export const GoalInput = Schema.Struct({ goal: Text, subgoal: Text, assignment: Delegation });
const Objection = Schema.Struct({
  protectedProperty: Text, evidence: Text, consequence: Text, resolutionConditions: Text,
});
const Ruling = Schema.Struct({
  side: Schema.Literals(["human", "middle-earth"]), reason: Text, evidence: Text,
  switchCondition: Text, invalidatedPremise: Schema.optionalKey(Text),
});
const Role = Schema.Struct({
  goalID: Schema.String, role: Schema.Literals(["owner", "reviewer", "wizard"]),
});
export const CoordinationState = Schema.Struct({
  version: Schema.Literal(1), directory: Schema.String,
  controller: Schema.String, owner: Schema.String,
  reviewer: Schema.optionalKey(Schema.String), active: Schema.optionalKey(Schema.String),
  contract: GoalInput, proposal: Schema.String,
  phase: Schema.Literals(["needs-review", "reviewing", "ready", "held", "ruling", "escalated"]),
  objection: Schema.optionalKey(Objection),
  rulings: Schema.Array(Schema.Struct({
    sessionID: Schema.String, ruling: Ruling, proposal: Schema.String,
    fingerprints: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
  })).check(Schema.isMaxLength(2)),
});
export type CoordinationState = typeof CoordinationState.Type;
const roles = {
  owner: ["read", "rings_delegate", "rings_review", "rings_resolve", "rings_status"],
  reviewer: ["read", "rings_assess"],
  wizard: ["read", "rings_rule"],
};
const instructions = {
  owner: "Own the supplied sub-goal. Use rings_review before delegating. Use rings_delegate for a fresh builder; inspect its files afterward. You cannot run checks: report required checks to One Ring. A hold blocks builder edits. Revise and review to resolve directly; use rings_resolve only for a genuine deadlock. Never claim verification or acceptance.",
  reviewer: "You are Nenya, the preservation reviewer. Protect essential value, not clutter. Read the actual scoped files. Assess the proposal against the goal. Call rings_assess exactly once with a concrete objection (property, evidence, consequence, resolutionConditions), or objection:null. Do not manufacture disagreement. You are read-only.",
  wizard: "Break this deadlock using the supplied goal, proposal, objection, prior ruling and actual files. Remain read-only. Call rings_rule exactly once. Cite evidence and a falsifiable switchCondition. A changed side in Round 2 requires the invalidatedPremise. Allegiance never expands permissions.",
};
const decodeRole = Schema.decodeUnknownOption(Role);

export const setupCoordination = (ctx: Plugin.Context, workspace: Workspace, gate: Semaphore.Semaphore) =>
  Effect.gen(function*() {
    const key = (id: string) => `coordination/${encodeURIComponent(ctx.location.directory)}/${id}`;
    const load = (id: string) => ctx.storage.get(key(id)).pipe(
      Effect.flatMap((value) => asToolError(Schema.decodeUnknownEffect(CoordinationState)(value))),
      Effect.tap((state) => Effect.sync(() => {
        if (state.directory !== ctx.location.directory) throw new Error("Goal belongs to another location");
      })),
    );
    const persist = (state: CoordinationState) => ctx.storage.set(key(state.controller),
      JSON.parse(JSON.stringify(state)));
    const member = (session: Session.Info) => decodeRole(session.metadata?.ringsRole);
    const identity = (context: Tool.Context, expected: typeof Role.Type["role"]) => Effect.gen(function*() {
      const session = yield* ctx.session.get({ sessionID: context.sessionID });
      const role = member(session);
      if (role._tag === "None" || role.value.role !== expected || session.location.directory !== ctx.location.directory) {
        throw new Error("Tool is outside this session's role");
      }
      const state = yield* load(role.value.goalID);
      const id = expected === "owner" ? state.owner : expected === "reviewer" ? state.reviewer : state.active;
      if (id !== context.sessionID) throw new Error("Session no longer owns this role");
      return state;
    });
    const fingerprints = (state: CoordinationState) => Effect.gen(function*() {
      const result: Record<string, string | null> = Object.create(null);
      for (const path of [...state.contract.assignment.files, ...state.contract.assignment.references ?? []]) {
        result[path] = (yield* workspace.snapshot(path)).revision;
      }
      return result;
    });
    const createRole = (state: CoordinationState, role: typeof Role.Type["role"]) => ctx.session.create({
      title: `Rings ${role}: ${state.contract.subgoal.slice(0, 60)}`,
      location: ctx.location,
      agent: Agent.ID.make(`rings-${role}`),
      metadata: { ringsRole: { goalID: state.controller, role } },
      permissions: [
        { action: "*", resource: "*", effect: "deny" },
        ...[...state.contract.assignment.files, ...state.contract.assignment.references ?? []].map((resource) =>
          ({ action: "read", resource, effect: "allow" as const })),
        ...roles[role].filter((action) => action.startsWith("rings_")).map((action) =>
          ({ action, resource: "*", effect: "allow" as const })),
        ...(role === "owner" ? state.contract.assignment.files.map((resource) =>
          ({ action: "edit", resource, effect: "allow" as const })) : []),
      ],
    });
    const run = (state: CoordinationState, id: string, context: Tool.Context) =>
      runSession(ctx, Session.ID.make(id), JSON.stringify(state), context);

    yield* ctx.command.transform((editor) => {
      editor.add({
        name: "rings-goal", description: "Start one bounded coordination slice from a goal/subgoal/assignment JSON contract.",
        execute: ({ sessionID, prompt }) => asToolError(Effect.gen(function*() {
          const raw = yield* Effect.try({
            try: () => JSON.parse(prompt.text) as unknown,
            catch: () => new Error("Expected GoalInput JSON"),
          });
          const contract = yield* Schema.decodeUnknownEffect(GoalInput)(raw);
          validateDelegation(contract.assignment);
          for (const text of [contract.goal, contract.subgoal]) if (!text.trim()) throw new Error("Empty goal");
          const controller = yield* ctx.session.get({ sessionID });
          if (controller.location.directory !== ctx.location.directory
            || controller.metadata?.ringsRole || controller.metadata?.ringsWorker
            || ["rings-worker", "rings-owner", "rings-reviewer", "rings-wizard"].includes(controller.agent ?? "")) {
            throw new Error("Controller must be a top-level project session");
          }
          if (yield* ctx.storage.get(key(sessionID))) throw new Error("This session already has a Rings goal");
          for (const agent of ["rings-worker", "rings-owner", "rings-reviewer", "rings-wizard"]) {
            yield* ctx.agent.get({ agentID: Agent.ID.make(agent) });
          }
          yield* ctx.permission.assert({
            sessionID, ...controller.agent ? { agent: controller.agent } : {}, action: "read",
            resources: [...contract.assignment.files, ...contract.assignment.references ?? []],
          });
          yield* ctx.permission.assert({
            sessionID, ...controller.agent ? { agent: controller.agent } : {}, action: "edit",
            resources: [...contract.assignment.files],
          });
          const owner = yield* Effect.gen(function*() {
            if (yield* ctx.storage.get(key(sessionID))) throw new Error("This session already has a Rings goal");
            let state: CoordinationState = {
              version: 1, directory: ctx.location.directory, controller: sessionID, owner: "",
              contract, proposal: contract.assignment.task, phase: "needs-review", rulings: [],
            };
            const created = yield* createRole(state, "owner");
            state = { ...state, owner: created.id };
            // Persist before admitting work. A failure after this boundary requires inspection, never replay.
            yield* persist(state);
            return created;
          }).pipe(gate.withPermit);
          yield* ctx.session.instructions.entry.put({ sessionID: owner.id, key: "rings-contract", value: JSON.stringify(contract) });
          yield* ctx.session.synthetic({ sessionID, resume: false, text: JSON.stringify({ ownerSessionID: owner.id }) });
          yield* ctx.session.prompt({ sessionID: owner.id, text: JSON.stringify(contract) });
        })),
      });
      editor.add({
        name: "rings-status", description: "Inspect this controller's persisted coordination state without a model request.",
        execute: ({ sessionID }) => load(sessionID).pipe(
          Effect.flatMap((state) => ctx.session.synthetic({ sessionID, resume: false, text: JSON.stringify(state) })),
          Effect.asVoid,
        ),
      });
      editor.add({
        name: "rings-reconcile", description: "Explicitly stop an uncertain review/ruling and retain its hold. Never replays work.",
        execute: ({ sessionID }) => asToolError(Effect.gen(function*() {
          const state = yield* load(sessionID);
          if (!state.active || !["reviewing", "ruling"].includes(state.phase)) throw new Error("No uncertain review or ruling");
          const active = Session.ID.make(state.active);
          yield* ctx.session.interrupt({ sessionID: active, resume: false });
          yield* ctx.session.wait({ sessionID: active }).pipe(Effect.timeout("10 seconds"));
          yield* Effect.gen(function*() {
            const current = yield* load(sessionID);
            if (current.active === active && ["reviewing", "ruling"].includes(current.phase)) {
              yield* persist({ ...current, active: undefined, phase: current.objection ? "held" : "needs-review" });
            }
          }).pipe(gate.withPermit);
        })),
      });
    });
    yield* ctx.tool.transform((editor) => {
      editor.add({
        name: "status", description: "Owner only. Read the durable contract, holds and rulings.",
        options: { namespace: "rings", codemode: false }, input: Schema.Struct({}),
        execute: (_, context) => asToolError(identity(context, "owner").pipe(
          Effect.tap(() => authorize(ctx, context, "rings_status", ["*"])), Effect.map(output))),
      });
      editor.add({
        name: "review", description: "Owner only. Ask the persistent reviewer to inspect a proposal or resolve an objection directly.",
        options: { namespace: "rings", codemode: false }, input: Schema.Struct({ proposal: Text }),
        execute: ({ proposal }, context) => asToolError(Effect.gen(function*() {
          const state = yield* identity(context, "owner");
          yield* authorize(ctx, context, "rings_review", ["*"]);
          if (["reviewing", "ruling", "escalated"].includes(state.phase)) throw new Error("Inspect or reconcile the existing decision first");
          if (state.rulings.some((entry) => entry.proposal === proposal)) {
            throw new Error("Revise the proposal before re-reviewing after a Wizard ruling");
          }
          const reviewer = state.reviewer ?? (yield* createRole(state, "reviewer")).id;
          yield* persist({ ...state, reviewer, active: reviewer, proposal, phase: "reviewing" });
          return { controller: state.controller, reviewer };
        }).pipe(gate.withPermit, Effect.flatMap(({ controller, reviewer }) => Effect.gen(function*() {
          yield* run(yield* load(controller), reviewer, context);
          const state = yield* identity(context, "owner");
          if (state.phase === "reviewing") throw new Error("Reviewer returned no assessment; inspect and reconcile");
          return output(state);
        })))),
      });
      editor.add({
        name: "assess", description: "Reviewer only. Record one evidence-backed objection or clear the reviewed proposal.",
        options: { namespace: "rings", codemode: false }, input: Schema.Struct({ objection: Schema.NullOr(Objection) }),
        execute: ({ objection }, context) => asToolError(Effect.gen(function*() {
          const state = yield* identity(context, "reviewer");
          yield* authorize(ctx, context, "rings_assess", ["*"]);
          if (state.phase !== "reviewing" || state.active !== context.sessionID) throw new Error("No active review");
          yield* persist({ ...state, active: undefined, objection: objection ?? undefined, phase: objection ? "held" : "ready" });
          return output({ recorded: true });
        }).pipe(gate.withPermit)),
      });
      editor.add({
        name: "resolve", description: "Owner only. Invoke a fresh read-only Wizard for a deadlock. Round 2 needs changed file evidence or a revised proposal.",
        options: { namespace: "rings", codemode: false },
        input: Schema.Struct({ deadlock: Text, plan_delta: Schema.optionalKey(Text),
          evidence_delta: Schema.optionalKey(Schema.Struct({ path: Text, revision: Text })) }),
        execute: (input, context) => asToolError(Effect.gen(function*() {
          const state = yield* identity(context, "owner");
          yield* authorize(ctx, context, "rings_resolve", ["*"]);
          if (!state.objection || !["held", "ready"].includes(state.phase) || state.rulings.length >= 2) {
            throw new Error("No eligible deadlock or the two-round cap was reached");
          }
          if (!input.deadlock.trim()) throw new Error("Name the deadlock");
          const proposal = input.plan_delta ?? state.proposal;
          const last = state.rulings.at(-1);
          if (last) {
            const planChanged = !!proposal.trim() && proposal !== last.proposal;
            let evidenceChanged = false;
            if (input.evidence_delta) {
              const { path, revision } = input.evidence_delta;
              if (!Object.hasOwn(last.fingerprints, path)) throw new Error("Evidence outside goal scope");
              const current = yield* workspace.snapshot(path);
              evidenceChanged = current.revision === revision && revision !== last.fingerprints[path];
            }
            if (!planChanged && !evidenceChanged) throw new Error("Round 2 requires a concrete evidence_delta or plan_delta");
          }
          const wizard = yield* createRole(state, "wizard");
          const next = { ...state, proposal, phase: "ruling" as const, active: wizard.id };
          yield* persist(next);
          return { next, wizard };
        }).pipe(gate.withPermit, Effect.flatMap(({ next, wizard }) => Effect.gen(function*() {
          yield* runSession(ctx, wizard.id, JSON.stringify({ ...next, deadlock: input.deadlock, delta: input }), context);
          const state = yield* identity(context, "owner");
          if (state.phase === "ruling") throw new Error("Wizard returned no ruling; inspect and reconcile");
          return output(state);
        })))),
      });
      editor.add({
        name: "rule", description: "Wizard only. Record one ruling with evidence and a falsifiable switch condition.",
        options: { namespace: "rings", codemode: false }, input: Ruling,
        execute: (ruling, context) => asToolError(Effect.gen(function*() {
          const state = yield* identity(context, "wizard");
          yield* authorize(ctx, context, "rings_rule", ["*"]);
          if (state.phase !== "ruling" || state.rulings.length >= 2) throw new Error("No active Wizard round");
          if (Object.values(ruling).some((value) => !value.trim())) throw new Error("Empty ruling field");
          const prior = state.rulings.at(-1);
          if (prior && prior.ruling.side !== ruling.side && !ruling.invalidatedPremise?.trim()) {
            throw new Error("Switching sides requires the invalidated premise");
          }
          const record = { sessionID: context.sessionID, ruling, proposal: state.proposal, fingerprints: yield* fingerprints(state) };
          const phase = ruling.side === "human" ? "ready" : prior ? "escalated" : "held";
          yield* persist({ ...state, phase, active: undefined, rulings: [...state.rulings, record] });
          if (ruling.side === "human" || phase === "escalated") {
            yield* ctx.session.synthetic({
              sessionID: Session.ID.make(state.controller), resume: false,
              text: JSON.stringify({ source: "rings-wizard", phase, ruling, sessionID: context.sessionID }),
            });
          }
          return output({ recorded: true, phase });
        }).pipe(gate.withPermit)),
      });
    });
    return {
      context: (session: Session.Info, event: { tools: Record<string, unknown>; system: Array<{ type: "text"; text: string }> }) => {
        const role = member(session);
        if (role._tag === "None") {
          if (session.metadata?.ringsRole) {
            for (const name of Object.keys(event.tools)) delete event.tools[name];
            event.system.push({ type: "text", text: "Invalid Rings role metadata. Inspect the native session; do not act." });
            return true;
          }
          for (const name of ["rings_status", "rings_review", "rings_resolve", "rings_assess", "rings_rule"]) delete event.tools[name];
          return false;
        }
        for (const name of Object.keys(event.tools)) if (!roles[role.value.role].includes(name)) delete event.tools[name];
        event.system.push({ type: "text", text: instructions[role.value.role] });
        return true;
      },
      before: (session: Session.Info, tool: string) => Effect.sync(() => {
        const role = member(session);
        if (session.metadata?.ringsRole && role._tag === "None") throw new Error("Invalid coordination role");
        if (role._tag === "Some" && (!roles[role.value.role].includes(tool) || session.location.directory !== ctx.location.directory)) {
          throw new Error("Tool outside coordination role");
        }
      }),
      delegation: (context: Tool.Context, task: typeof Delegation.Type) => Effect.gen(function*() {
        const session = yield* ctx.session.get({ sessionID: context.sessionID });
        if (context.agent !== "rings-owner" && !session.metadata?.ringsRole) return undefined;
        const state = yield* identity(context, "owner");
        if (state.phase !== "ready") throw new Error("Goal has an unresolved hold or needs review");
        const approved = state.contract.assignment;
        if (task.files.some((path) => !approved.files.includes(path))
          || [...task.files, ...task.references ?? []].some((path) => ![...approved.files, ...approved.references ?? []].includes(path))
          || task.checks.some((check) => !approved.checks.includes(check))
          || approved.checks.some((check) => !task.checks.includes(check))) throw new Error("Assignment expands the approved contract or changes required checks");
        return state.controller;
      }),
      write: (goalID: string | undefined) => goalID ? load(goalID).pipe(Effect.tap((state) => Effect.sync(() => {
        if (state.phase !== "ready") throw new Error("Goal has an unresolved hold");
      })), Effect.asVoid) : Effect.void,
    };
  });
