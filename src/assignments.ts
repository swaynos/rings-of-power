import { Effect, Schema, Semaphore, Stream } from "effect";
import { Agent, type Plugin, type Tool } from "@opencode/plugin/effect";
import { Session } from "@opencode/schema/session";
import { Assignment, assignment, Delegation, ringsAgents, validateDelegation } from "./contracts.js";
import { asToolError, authorize, output } from "./runtime.js";

export const setupAssignments = (ctx: Plugin.Context) => Effect.gen(function*() {
  const scope = yield* Effect.scope;
  const reviewerGates = new Map<string, Semaphore.Semaphore>();

  const list = () => Effect.gen(function*() {
    const sessions: Session.Info[] = [];
    let cursor: Session.ListCursor | undefined;
    do {
      const page = yield* ctx.session.list(cursor ? { cursor } : { directory: ctx.location.directory, limit: 100 });
      sessions.push(...page.data);
      cursor = page.cursor.next;
    } while (cursor);
    return sessions;
  });

  const control = (sessionID: Session.ID, isStopped: boolean) => Effect.gen(function*() {
    const session = yield* ctx.session.get({ sessionID });
    yield* ctx.session.update({ sessionID, metadata: { ...session.metadata, ringsControl: { stopped: isStopped } } });
  });

  const stopped = (session: Session.Info) =>
    (session.metadata?.ringsControl as { stopped?: boolean } | undefined)?.stopped === true;

  const managed = (session: Session.Info) =>
    ringsAgents.includes(session.agent ?? "") || !!session.metadata?.ringsAssignment || !!session.metadata?.ringsControl;

  const inWorkflow = (session: Session.Info) => Effect.gen(function*() {
    let current = session;
    const visited = new Set<string>();
    while (!visited.has(current.id)) {
      visited.add(current.id);
      if (managed(current)) return true;
      if (!current.parentID) return false;
      current = yield* ctx.session.get({ sessionID: current.parentID });
    }
    return false;
  });

  const children = (sessions: Session.Info[], owner: string) => sessions.filter((session) => {
    const value = assignment(session.metadata?.ringsAssignment);
    return session.parentID === owner || (value._tag === "Some" && value.value.owner === owner);
  });

  const stop = (sessionID: Session.ID): Effect.Effect<void, unknown> => Effect.gen(function*() {
    yield* control(sessionID, true);
    const sessions = yield* list();
    const visited = new Set<string>([sessionID]);
    const descend = (owner: Session.ID): Effect.Effect<void, unknown> => Effect.gen(function*() {
      for (const child of children(sessions, owner)) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        yield* control(child.id, true);
        yield* ctx.session.interrupt({ sessionID: child.id, resume: false });
        yield* descend(child.id);
      }
    });
    yield* descend(sessionID);
  });

  const result = (sessionID: Session.ID) => Effect.gen(function*() {
    const session = yield* ctx.session.get({ sessionID });
    const history = yield* ctx.session.context({ sessionID });
    return {
      sessionID,
      outcome: session.outcome ?? "running",
      cost: session.cost,
      tokens: session.tokens,
      assignment: session.metadata?.ringsAssignment ?? null,
      report: history.findLast((message) => message.type === "assistant"),
    };
  });

  const start = (task: typeof Delegation.Type, context: Tool.Context) => asToolError(Effect.gen(function*() {
    validateDelegation(task);
    const owner = yield* ctx.session.get({ sessionID: context.sessionID });
    if (stopped(owner)) return yield* Effect.interrupt;
    yield* control(owner.id, false);
    const existing = task.sessionID ? yield* ctx.session.get({ sessionID: Session.ID.make(task.sessionID) }) : undefined;
    const agent = Agent.ID.make(task.agent ?? existing?.agent ?? "rings-worker");
    yield* authorize(ctx, context, "rings_delegate", [agent]);
    const workerProfile = yield* ctx.agent.get({ agentID: agent });
    let session: Session.Info;
    if (existing) {
      session = existing;
      const previous = assignment(session.metadata?.ringsAssignment);
      if ((previous._tag === "None" || previous.value.owner !== owner.id) && session.parentID !== owner.id) {
        throw new Error("Continue an assignment owned by this session");
      }
      if (task.agent && agent !== session.agent) yield* ctx.session.switchAgent({ sessionID: session.id, agent });
    } else {
      session = yield* ctx.session.create({
        title: task.task.slice(0, 100),
        parentID: owner.id,
        agent,
        location: ctx.location,
        ...(workerProfile.data.model ? {} : { model: owner.model }),
        ...(owner.permissions?.length ? { permissions: owner.permissions } : {}),
      });
    }
    const state: Assignment = { owner: owner.id, task };
    const current = yield* ctx.session.get({ sessionID: session.id });
    yield* ctx.session.update({
      sessionID: session.id,
      metadata: { ...current.metadata, ringsAssignment: state, ringsControl: { stopped: false } },
    });
    const entries = yield* ctx.session.instructions.entry.list({ sessionID: owner.id });
    const goal = entries.find((entry) => entry.key === "rings-goal");
    if (goal) yield* ctx.session.instructions.entry.put({ sessionID: session.id, key: "rings-goal", value: goal.value });
    yield* context.progress({ sessionID: session.id, owner: owner.id });
    yield* ctx.session.prompt({ sessionID: session.id, text: JSON.stringify(task) });
    if (stopped(yield* ctx.session.get({ sessionID: owner.id }))) {
      yield* stop(owner.id);
      return yield* Effect.interrupt;
    }
    return output({ sessionID: session.id, status: "running", task });
  }));

  yield* ctx.session.hook("prompt", (event) => Effect.gen(function*() {
    if (yield* inWorkflow(yield* ctx.session.get({ sessionID: event.sessionID }))) yield* control(event.sessionID, false);
  }).pipe(Effect.orDie));

  yield* ctx.session.hook("context", (event) => Effect.gen(function*() {
    if (stopped(yield* ctx.session.get({ sessionID: Session.ID.make(event.sessionID) }))) yield* Effect.interrupt;
  }).pipe(Effect.orDie));

  yield* ctx.event.subscribe({ types: ["session.execution.interrupted"] }).pipe(
    Stream.runForEach((event) => Effect.gen(function*() {
      const session = yield* ctx.session.get({ sessionID: event.data.sessionID });
      if (managed(session) && !stopped(session)) yield* stop(event.data.sessionID);
    }).pipe(
      Effect.catchCause((cause) => Effect.logWarning("Stop propagation failed", { cause: String(cause) })),
    )),
    Effect.forkIn(scope),
  );

  const status = (sessionID: Session.ID) => Effect.gen(function*() {
    const sessions = yield* list();
    const ids = new Set<string>([sessionID]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of [...ids]) for (const child of children(sessions, id)) {
        if (!ids.has(child.id)) { ids.add(child.id); changed = true; }
      }
    }
    return sessions.filter((session) => ids.has(session.id)).map((session) => ({
      sessionID: session.id,
      parentID: session.parentID,
      agent: session.agent,
      outcome: session.outcome,
      cost: session.cost,
      tokens: session.tokens,
      time: session.time,
      assignment: session.metadata?.ringsAssignment,
      stopped: stopped(session),
    }));
  });

  yield* ctx.command.transform((editor) => {
    editor.add({
      name: "rings-stop",
      description: "Stop this workflow and its descendants, including when this controller is idle.",
      execute: ({ sessionID }) => stop(sessionID).pipe(
        Effect.andThen(ctx.session.interrupt({ sessionID, resume: false })),
        Effect.asVoid,
        Effect.orDie,
      ),
    });
    editor.add({
      name: "rings-status",
      description: "Inspect owned sessions, outcomes, and usage without a model request.",
      execute: ({ sessionID }) => Effect.gen(function*() {
        yield* ctx.session.synthetic({ sessionID, resume: false, text: JSON.stringify(yield* status(sessionID)) });
      }).pipe(Effect.orDie),
    });
  });

  yield* ctx.tool.transform((editor) => {
    editor.namespace({ name: "rings", description: "Open-ended assignments and advisory perspectives." });
    editor.add({
      name: "delegate",
      description: "Start a background assignment or continue an owned session.",
      input: Delegation,
      options: { namespace: "rings", codemode: true, pinned: true },
      execute: start,
    });
    editor.add({
      name: "review",
      description: "Ask Nenya, Vilya, or Narya for advisory review, reusing that perspective's session.",
      input: Schema.Struct({
        task: Schema.String,
        perspective: Schema.optionalKey(Schema.Literals(["nenya", "vilya", "narya"])),
        sessionID: Schema.optionalKey(Schema.String),
      }),
      options: { namespace: "rings", codemode: true, pinned: true },
      execute: ({ task, perspective = "nenya", sessionID }, context) => {
        const key = `${context.sessionID}/${perspective}`;
        let reviewerGate = reviewerGates.get(key);
        if (!reviewerGate) reviewerGates.set(key, reviewerGate = Semaphore.makeUnsafe(1));
        return asToolError(Effect.gen(function*() {
          const agent = `rings-${perspective}`;
          const previous = (yield* list()).find((session) => {
            const value = assignment(session.metadata?.ringsAssignment);
            return value._tag === "Some" && value.value.owner === context.sessionID && session.agent === agent;
          });
          return yield* start({ task, agent, sessionID: sessionID ?? previous?.id }, context);
        }).pipe(reviewerGate.withPermit));
      },
    });
    editor.add({
      name: "resolve",
      description: "Start a fresh independent Wizard investigation for a concrete dispute.",
      input: Schema.Struct({ task: Schema.String }),
      options: { namespace: "rings", codemode: true, pinned: true },
      execute: ({ task }, context) => start({ task, agent: "rings-wizard" }, context),
    });
    editor.add({
      name: "wait",
      description: "Wait for an owned assignment and return its native outcome and report.",
      input: Schema.Struct({ sessionID: Schema.String }),
      options: { namespace: "rings", codemode: true, pinned: true },
      execute: ({ sessionID }, context) => asToolError(Effect.gen(function*() {
        const id = Session.ID.make(sessionID);
        const child = yield* ctx.session.get({ sessionID: id });
        const value = assignment(child.metadata?.ringsAssignment);
        if ((value._tag === "None" || value.value.owner !== context.sessionID) && child.parentID !== context.sessionID) {
          throw new Error("Join an assignment owned by this session");
        }
        const wait = ctx.session.wait({ sessionID: id });
        yield* context.cancel ? Effect.raceFirst(wait, context.cancel.pipe(Effect.andThen(Effect.interrupt))) : wait;
        return output(yield* result(id));
      })),
    });
    editor.add({
      name: "status",
      description: "Read workflow session links, native outcomes, and per-session usage.",
      input: Schema.Struct({}),
      options: { namespace: "rings", codemode: true, pinned: true },
      execute: (_, context) => asToolError(status(context.sessionID).pipe(Effect.map(output))),
    });
  });

  return { start, status, stop };
});
