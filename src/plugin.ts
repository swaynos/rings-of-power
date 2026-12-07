import { Cause, Effect, Schema, Semaphore, Stream } from "effect";
import { Agent, Plugin, Tool } from "@opencode/plugin/effect";
import { Session } from "@opencode/schema/session";

export const compatibility = {
  minimum: "2.3.0",
  tested: "2.3.0",
  effect: "4.1.0",
} as const;

export function isSupportedOpenCodeVersion(version: string): boolean {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?(?:\+.*)?$/.exec(version.trim());
  if (match === null) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (major !== 2) return major > 2;
  if (minor !== 3) return minor > 3;
  return patch > 0 || match[4] === undefined;
}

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
const agentNames: Readonly<Partial<Record<string, string>>> = {
  "ash-nazg": "Ash nazg - coordinator",
  "rings-worker": "Nine - worker",
  "rings-owner": "Seven - owner",
  "rings-nenya": "Nenya - value",
  "rings-vilya": "Vilya - reasoning",
  "rings-narya": "Narya - cohesion",
  "rings-wizard": "Wizard - tie-breaker",
};

export const roleDescriptions: Readonly<Record<(typeof roleAgents)[number], string>> = {
  "rings-worker": "Investigate, implement, and verify a fresh bounded assignment.",
  "rings-owner": "Own a multi-task outcome; delegate bounded work, integrate, and verify.",
  "rings-wizard": "Investigate an unresolved dispute independently and recommend a resolution.",
  "rings-nenya": "Preserve essential value and simplicity.",
  "rings-vilya": "Challenge reasoning, assumptions, and failure modes.",
  "rings-narya": "Preserve cohesion and comprehensibility.",
};

export function delegationRoles(caller: string): readonly string[] {
  if (caller === primaryAgent) return ["rings-worker", "rings-owner", "rings-wizard"];
  if (caller === "rings-owner") return ["rings-worker"];
  return [];
}

type CatalogProfile = { readonly id: string; readonly mode: string; readonly description?: string };
const catalogMarker = "Rings delegation roles (native permissions and depth limits still apply):";

export function enrichSubagentDescription(description: string, caller: string, profiles: readonly CatalogProfile[]): string {
  if (description.includes(catalogMarker)) return description;
  const lines = delegationRoles(caller).flatMap((id) => {
    const profile = profiles.find((agent) => agent.id === id && agent.mode !== "primary");
    if (!profile || description.split("\n").some((line) => line.startsWith(`- ${id}:`))) return [];
    const summary = profile.description?.trim() || roleDescriptions[id as keyof typeof roleDescriptions];
    return [`- ${id}: ${summary.replace(/\s+/g, " ").slice(0, 180)}`];
  });
  if (!lines.length) return description;
  const block = `${catalogMarker}\n${lines.join("\n")}\n\n`;
  const heading = "Available subagents:\n";
  const index = description.indexOf(heading);
  // Keep role IDs near the native heading: some providers retain only this
  // portion of long subagent descriptions. Never truncate native entries here.
  return index < 0
    ? `${description}\n\n${heading}${block.trimEnd()}`
    : `${description.slice(0, index + heading.length)}${block}${description.slice(index + heading.length)}`;
}

const completionInstructions = [
  'Before claiming a requirement is met, ask: "Could this check pass while the required behavior still fails?"',
  "If yes, inspect the missing behavior or report it as unverified. Distinguish a failed check from missing evidence.",
  "Use relevant existing evidence for the current integrated code. Do not repeat a sufficient check merely because another agent ran it.",
  "Treat a subagent check claim as sufficient only when it cites the exact command, pass-fail result, and exercised behavior; otherwise inspect or run the missing check.",
  "Do not expand the user's requirements or permissions to obtain evidence. Report material verification limits plainly.",
].join("\n");

export const directInstructions = [
  "You are Ash nazg. Complete the user's objective with full Build capabilities.",
  "Choose direct work or delegation based on what fits the task; run independent work in parallel.",
  "Delegate with native `subagent`: `rings-worker` for fresh bounded tasks, `rings-owner` for multi-task sub-goal outcomes, and `rings-wizard` for fresh evidence-based dispute tie-breakers (pass `sessionID` to continue an owner or request builder rework).",
  "Prefer those Rings roles for their matching assignments; their configured models apply automatically. Native `general` has no role model and inherits your model unless configured otherwise; retain it for appropriate or explicitly requested work. Do not set a model override merely to select a Rings role.",
  "Consult persistent Elven reviewers with `tools.rings.review` (`nenya` for essential value, `vilya` for reasoning and assumptions, `narya` for cohesion) selectively when tradeoffs or assumptions warrant scrutiny.",
  "Pass clear plain-text objectives, constraints, and relevant context in each prompt; Wizards start fresh without prior plans or debate.",
  "Wait for background subagents before claiming their results, verify integrated behavior proportionally, and report unfinished work plainly.",
  "Compare the available evidence with the user's goal, including when you work without subagents.",
  completionInstructions,
].join("\n");

const roleInstructions: Record<(typeof roleAgents)[number], string> = {
  "rings-worker": "Complete the assignment. Discover files, adapt your approach within the objective, run relevant checks, and report changed files, evidence, and any blockers.\nReport each check command, its pass-fail result, what each check exercised, and any required behavior that remains unverified.\n" + completionInstructions,
  "rings-owner": "Own the sub-goal outcome end-to-end. Investigate, build, delegate bounded tasks to `rings-worker` via `subagent` (pass `sessionID` for rework), integrate, and verify that the combined result holds.\nCompare worker evidence with the assigned outcome. Inspect missing required behavior or request a focused check.\n" + completionInstructions,
  "rings-nenya": "You are Nenya: protect essential value, simplicity, and core qualities over clutter. Cite concrete evidence, consequences, and a practical resolution.",
  "rings-vilya": "You are Vilya: test the reasoning, hidden assumptions, and failure modes against the objective. Cite concrete evidence, counterexamples, and a practical resolution.",
  "rings-narya": "You are Narya: protect project cohesion, clear boundaries, and comprehensibility. Cite concrete evidence, consequences, and a practical resolution.",
  "rings-wizard": "Investigate the concrete dispute independently against ground truth in the codebase. Recommend the side backed by evidence and state what new evidence would change it.",
};

export const asToolError = <A, R>(effect: Effect.Effect<A, unknown, R>) => effect.pipe(
  Effect.catchCause((cause) => {
    if (Cause.hasInterrupts(cause)) return Effect.interrupt;
    const error = Cause.squash(cause);
    if (Cause.hasDies(cause) && !(error instanceof Tool.Error)
      && !(error instanceof Error && !("_tag" in error))) return Effect.die(error);
    return Effect.fail(error instanceof Tool.Error ? error : new Tool.Error({ message: String(error) }));
  }),
);

const Perspectives = Schema.Literals(["nenya", "vilya", "narya"]);
const NonEmptyText = Schema.String.check(Schema.isPattern(/\S/));

export const buildPlugin = () => Plugin.define({
  id: "rings-of-power",
  effect: (ctx) => Effect.gen(function*() {
    if (!isSupportedOpenCodeVersion(ctx.app.version)) throw new Error(`OpenCode >=${compatibility.minimum} is required`);
    if (ctx.app.version !== compatibility.tested) yield* Effect.logWarning("Untested OpenCode contract", {
      runtime: ctx.app.version, tested: compatibility.tested,
    });

    const scope = yield* Effect.scope;
    const reviewerGates = new Map<string, Semaphore.Semaphore>();

    const listSessions = () => Effect.gen(function*() {
      const sessions: Session.Info[] = [];
      let cursor: Session.ListCursor | undefined;
      do {
        const page = yield* ctx.session.list(cursor ? { cursor } : { directory: ctx.location.directory, limit: 100 });
        sessions.push(...page.data);
        cursor = page.cursor.next;
      } while (cursor);
      return sessions;
    });

    const setStopped = (sessionID: Session.ID, stopped: boolean) => Effect.gen(function*() {
      const session = yield* ctx.session.get({ sessionID });
      yield* ctx.session.update({ sessionID, metadata: { ...session.metadata, ringsControl: { stopped } } });
    });

    const isStopped = (session: Session.Info) =>
      (session.metadata?.ringsControl as { stopped?: boolean } | undefined)?.stopped === true;

    const isManaged = (session: Session.Info) =>
      ringsAgents.includes(session.agent ?? "") || !!session.metadata?.ringsControl;

    const inWorkflow = (session: Session.Info) => Effect.gen(function*() {
      let current = session;
      const visited = new Set<string>();
      while (!visited.has(current.id)) {
        visited.add(current.id);
        if (isManaged(current)) return true;
        if (!current.parentID) return false;
        current = yield* ctx.session.get({ sessionID: current.parentID });
      }
      return false;
    });

    const stopTree = (sessionID: Session.ID): Effect.Effect<void, unknown> => Effect.gen(function*() {
      yield* setStopped(sessionID, true);
      const sessions = yield* listSessions();
      const visited = new Set<string>([sessionID]);
      const descend = (owner: Session.ID): Effect.Effect<void, unknown> => Effect.gen(function*() {
        for (const child of sessions.filter((s) => s.parentID === owner)) {
          if (visited.has(child.id)) continue;
          visited.add(child.id);
          yield* setStopped(child.id, true);
          yield* ctx.session.interrupt({ sessionID: child.id, resume: false });
          yield* descend(child.id);
        }
      });
      yield* descend(sessionID);
    });

    yield* ctx.agent.transform((editor) => {
      editor.update(primaryAgent, (agent) => {
        agent.name = Agent.Name.make(agentNames[primaryAgent]!);
        agent.hidden = false;
      });
      for (const id of new Set([...roleAgents, ...editor.list().map((agent) => agent.id)])) {
        if (!id.startsWith("rings-")) continue;
        editor.update(id, (agent) => {
          const name = agentNames[id];
          if (name) agent.name = Agent.Name.make(name);
          if (!agent.description?.trim() && id in roleDescriptions) {
            agent.description = roleDescriptions[id as keyof typeof roleDescriptions];
          }
          agent.hidden = true;
          agent.mode = "subagent";
        });
      }
    });

    for (const hook of ["context", "compaction", "generate"] as const) {
      yield* ctx.session.hook(hook, (event) => Effect.gen(function*() {
        const tool = event.tools.subagent;
        if (!tool || !delegationRoles(event.agent).length) return;
        const profiles = yield* ctx.agent.list({ location: ctx.location });
        tool.description = enrichSubagentDescription(tool.description, event.agent, profiles.data);
      }).pipe(Effect.orDie));
    }

    yield* ctx.session.hook("prompt", (event) => Effect.gen(function*() {
      if (yield* inWorkflow(yield* ctx.session.get({ sessionID: event.sessionID }))) yield* setStopped(event.sessionID, false);
    }).pipe(Effect.orDie));

    yield* ctx.session.hook("context", (event) => Effect.gen(function*() {
      if (isStopped(yield* ctx.session.get({ sessionID: Session.ID.make(event.sessionID) }))) return yield* Effect.interrupt;
      if (event.agent === primaryAgent) event.system.push({ type: "text", text: directInstructions });
      const roleInstruction = roleInstructions[event.agent as (typeof roleAgents)[number]];
      if (roleInstruction) event.system.push({ type: "text", text: roleInstruction });
    }).pipe(Effect.orDie));

    yield* ctx.event.subscribe({ types: ["session.execution.interrupted"] }).pipe(
      Stream.runForEach((event) => Effect.gen(function*() {
        const session = yield* ctx.session.get({ sessionID: event.data.sessionID });
        if (isManaged(session) && !isStopped(session)) yield* stopTree(event.data.sessionID);
      }).pipe(
        Effect.catchCause((cause) => Effect.logWarning("Stop propagation failed", { cause: String(cause) })),
      )),
      Effect.forkIn(scope),
    );

    yield* ctx.tool.transform((editor) => {
      editor.namespace({ name: "rings", description: "Persistent Elven advisory reviews." });
      editor.add({
        name: "review",
        description: "Ask Nenya, Vilya, or Narya for advisory review, reusing that perspective's session for this controller.",
        input: Schema.Struct({
          prompt: NonEmptyText,
          perspective: Schema.optionalKey(Perspectives),
        }),
        options: { namespace: "rings", codemode: true, pinned: true },
        execute: ({ prompt, perspective = "nenya" }, context) => {
          const key = `${context.sessionID}/${perspective}`;
          let gate = reviewerGates.get(key);
          if (!gate) reviewerGates.set(key, gate = Semaphore.makeUnsafe(1));
          return asToolError(Effect.gen(function*() {
            const owner = yield* ctx.session.get({ sessionID: context.sessionID });
            if (isStopped(owner)) return yield* Effect.interrupt;
            const agent = Agent.ID.make(`rings-${perspective}`);
            yield* ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              action: "subagent",
              resources: [agent],
              save: [agent],
              source: { type: "tool", messageID: context.messageID, id: context.id },
            });
            const profile = yield* ctx.agent.get({ agentID: agent });
            const existing = (yield* listSessions()).find((s) => s.parentID === owner.id && s.agent === agent);
            const session = existing ?? (yield* ctx.session.create({
              title: `${perspective}: ${prompt.slice(0, 80)}`,
              parentID: owner.id,
              agent,
              location: ctx.location,
              ...(profile.data.model ? {} : { model: owner.model }),
              ...(owner.permissions?.length ? { permissions: owner.permissions } : {}),
            }));
            yield* setStopped(session.id, false);
            yield* context.progress({ sessionID: session.id, owner: owner.id });
            yield* ctx.session.prompt({ sessionID: session.id, text: prompt });
            return { content: JSON.stringify({ sessionID: session.id, agent, status: "running" }) };
          }).pipe(gate.withPermit));
        },
      });
    });

    yield* ctx.command.transform((editor) => {
      editor.add({
        name: "rings-stop",
        description: "Stop this workflow and its descendants, including when this controller is idle.",
        execute: ({ sessionID }) => stopTree(sessionID).pipe(
          Effect.andThen(ctx.session.interrupt({ sessionID, resume: false })),
          Effect.asVoid,
          Effect.orDie,
        ),
      });
      editor.add({
        name: "rings-doctor",
        description: "Run a zero-model-call health check of plugin version, profiles, tools, and commands.",
        execute: ({ sessionID }) => Effect.gen(function*() {
          const [session, agentsResult, tools, commandsResult] = yield* Effect.all([
            ctx.session.get({ sessionID }),
            ctx.agent.list({ location: ctx.location }),
            ctx.tool.list(),
            ctx.command.list({ location: ctx.location }),
          ]);
          const formatModel = (m?: { readonly providerID: string; readonly id: string; readonly variant?: string }) =>
            m ? `\`${m.providerID}/${m.id}${m.variant ? `#${m.variant}` : ""}\`` : "inherit";
          const byId = new Map(agentsResult.data.map((a) => [a.id as string, a]));
          const issues: string[] = [];

          const versionSupported = isSupportedOpenCodeVersion(ctx.app.version);
          if (!versionSupported) issues.push(`OpenCode ${ctx.app.version} is below minimum ${compatibility.minimum}`);
          const versionNote = !versionSupported
            ? `unsupported (requires >=${compatibility.minimum})`
            : ctx.app.version === compatibility.tested
              ? "supported, tested"
              : `supported; tested against ${compatibility.tested}`;

          const hasSubagent = tools.some((t) => t.id === "subagent");
          const hasReview = tools.some((t) =>
            t.id === "rings_review" || t.id === "rings.review" || (t.name === "review" && t.options?.namespace === "rings"));
          if (!hasSubagent) issues.push("native `subagent` tool not registered");
          if (!hasReview) issues.push("`tools.rings.review` not registered");

          const commandNames = new Set(commandsResult.data.map((c) => c.name));
          const hasDoctor = commandNames.has("rings-doctor");
          const hasStop = commandNames.has("rings-stop");
          if (!hasDoctor) issues.push("`/rings-doctor` command not registered");
          if (!hasStop) issues.push("`/rings-stop` command not registered");

          let presentCount = 0;
          const profileLines = ringsAgents.map((id) => {
            const agent = byId.get(id);
            if (!agent) {
              issues.push(`missing profile \`${id}\``);
              return `- \`${id}\`: **missing** (merge \`examples/opencode.jsonc\`)`;
            }
            presentCount++;
            const isPrimary = id === primaryAgent;
            const visibility = agent.hidden ? "hidden" : "visible";
            if (isPrimary && agent.hidden) issues.push("`ash-nazg` is hidden");
            if (!isPrimary && (!agent.hidden || agent.mode !== "subagent")) {
              issues.push(`\`${id}\` should be hidden subagent (got ${agent.mode}, ${visibility})`);
            }
            if (!agent.description?.trim() && !isPrimary) issues.push(`missing description for \`${id}\``);
            return `- \`${id}\` (${agent.name}): ${agent.mode}, ${visibility}, model ${formatModel(agent.model)}`;
          });

          const status = issues.length === 0 ? "OK" : `ISSUES (${issues.length})`;
          const lines = [
            `## Rings Doctor: ${status}`,
            "",
            `- **Plugin:** \`rings-of-power\` 0.1.0`,
            `- **OpenCode:** ${ctx.app.version} (${versionNote})`,
            `- **Session:** \`${session.agent ?? "unknown"}\`, model ${formatModel(session.model)}`,
            `- **Agent default model:** ${formatModel(byId.get(session.agent ?? "")?.model)} (a selected session model takes precedence)`,
            `- **Catalog additions:** ${delegationRoles(session.agent ?? "").map((id) => `\`${id}\``).join(", ") || "none for this agent"}`,
            "- **Catalog scope:** configuration check only; provider-request delivery is verified by integration tests. Native permissions and depth checks still apply.",
            `- **Tools:** \`subagent\` ${hasSubagent ? "ok" : "missing"}, \`tools.rings.review\` ${hasReview ? "ok" : "missing"}`,
            `- **Commands:** \`/rings-doctor\` ${hasDoctor ? "ok" : "missing"}, \`/rings-stop\` ${hasStop ? "ok" : "missing"}`,
            ...(issues.length > 0 ? [`- **Issues:** ${issues.join("; ")}`] : []),
            "",
            `### Profiles (${presentCount}/${ringsAgents.length})`,
            ...profileLines,
          ];
          yield* ctx.session.synthetic({
            sessionID,
            resume: false,
            text: lines.join("\n"),
          });
        }).pipe(Effect.asVoid, Effect.orDie),
      });
    });
  }).pipe(Effect.orDie),
});

export default buildPlugin();
