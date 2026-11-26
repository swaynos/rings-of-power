import { Effect } from "effect";
import { Agent, Plugin } from "@opencode/plugin/effect";
import { compatibility, isSupportedOpenCodeVersion } from "./compatibility.js";
import { primaryAgent, roleAgents } from "./contracts.js";
import { setupAssignments } from "./assignments.js";
import { setupCoordination } from "./coordination.js";

export { Delegation, validateDelegation } from "./contracts.js";
export { isSupportedOpenCodeVersion } from "./compatibility.js";

export const directInstructions = [
  "You are Ash nazg. Complete the user's objective with full Build capabilities.",
  "Choose direct work or delegation based on what fits the task; run independent work in parallel.",
  "Roles (delegate via tools.rings or subagent ID): rings-worker (bounded task builder), rings-owner (multi-task sub-goal owner), rings-nenya (essential value), rings-vilya (reasoning and assumptions), rings-narya (cohesion), rings-wizard (evidence-based tie-breaker for concrete disputes).",
  "Pass clear objectives, constraints, and relevant context in assignments; treat plans, file lists, and checks as revisable working notes.",
  "Use reviews selectively when competing tradeoffs or risky assumptions warrant scrutiny, and invoke a Wizard only for concrete deadlocks.",
  "Join background assignments before claiming their results, verify integrated behavior proportionally, and report unfinished work plainly.",
].join("\n");

const roleInstructions: Record<(typeof roleAgents)[number], string> = {
  "rings-worker": "Complete the assignment. Discover files, adapt your approach within the objective, run relevant checks, and report changed files, evidence, and any blockers.",
  "rings-owner": "Own the sub-goal outcome end-to-end. Investigate, build, delegate bounded tasks, integrate, and verify that the combined result holds.",
  "rings-nenya": "You are Nenya: protect essential value, simplicity, and core qualities over clutter. Cite concrete evidence, consequences, and a practical resolution.",
  "rings-vilya": "You are Vilya: test the reasoning, hidden assumptions, and failure modes against the objective. Cite concrete evidence, counterexamples, and a practical resolution.",
  "rings-narya": "You are Narya: protect project cohesion, clear boundaries, and comprehensibility. Cite concrete evidence, consequences, and a practical resolution.",
  "rings-wizard": "Investigate the concrete dispute independently against ground truth in the codebase. Recommend the side backed by evidence and state what new evidence would change it.",
};

export const buildPlugin = () => Plugin.define({
  id: "rings-of-power",
  effect: (ctx) => Effect.gen(function*() {
    if (!isSupportedOpenCodeVersion(ctx.app.version)) throw new Error(`OpenCode >=${compatibility.minimum} is required`);
    if (ctx.app.version !== compatibility.tested) yield* Effect.logWarning("Untested OpenCode contract", {
      runtime: ctx.app.version, tested: compatibility.tested,
    });
    yield* setupAssignments(ctx);
    yield* setupCoordination(ctx);
    yield* ctx.agent.transform((editor) => {
      editor.update(primaryAgent, (agent) => {
        agent.name = Agent.Name.make("Ash nazg");
        agent.hidden = false;
      });
      for (const id of new Set([...roleAgents, ...editor.list().map((agent) => agent.id)])) {
        if (!id.startsWith("rings-")) continue;
        editor.update(id, (agent) => {
          agent.hidden = true;
          agent.mode = "subagent";
        });
      }
    });
    yield* ctx.session.hook("context", (event) => Effect.sync(() => {
      if (event.agent === primaryAgent) event.system.push({ type: "text", text: directInstructions });
      const roleInstruction = roleInstructions[event.agent as (typeof roleAgents)[number]];
      if (roleInstruction) event.system.push({ type: "text", text: roleInstruction });
    }));
    yield* ctx.command.transform((editor) => editor.add({
      name: "rings-doctor",
      description: "Report capabilities, runtime version, and known limits without a model request.",
      execute: ({ sessionID }) => ctx.session.synthetic({
        sessionID,
        resume: false,
        text: JSON.stringify({
          plugin: "0.1.0",
          opencode: ctx.app.version,
          workflow: "open-ended",
          compatibility,
          primaryAgent,
          nativeTools: true,
          nativeSubagents: true,
          reviews: "advisory",
          persistence: "native sessions",
        }),
      }).pipe(Effect.asVoid),
    }));
  }).pipe(Effect.orDie),
});
export default buildPlugin();
