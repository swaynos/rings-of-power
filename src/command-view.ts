import type { Plugin } from "@opencode/plugin/tui";
import type { CommandOutcome } from "./command-outcome.js";

async function bounded<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Response timed out. Outcome unknown; inspect before retrying.")), 5000);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

/** Native commands return no body. Read the independent durable result after
 * the request, even on failure. Never resubmit a timed-out command. */
export function setupCommandOutcomes(ctx: Plugin.Context, names = ["rings-stop", "rings-resource-clear", "rings-resume", "rings-reconcile", "rings-correct"]): void {
  ctx.keymap.layer(() => ({
    mode: "global",
    commands: [...names.map(name => ({
      id: `rings.command.${name}`, title: name, group: "Rings", palette: true as const,
      slash: { name, arguments: true as const },
      run: async (text?: string) => {
        const route = ctx.ui.router.current(); if (route.type !== "session") return;
        try {
          await bounded((async () => {
            const before = await ctx.client.session.get({ sessionID: route.sessionID });
            const previous = (before.metadata?.commandOutcomes as Record<string, CommandOutcome> | undefined)?.[name];
            let error: unknown;
            try { await ctx.client.session.command({ sessionID: route.sessionID, name, text: text ?? "" }); }
            catch (cause) { error = cause; }
            const session = await ctx.client.session.get({ sessionID: route.sessionID });
            const receipt = (session.metadata?.commandOutcomes as Record<string, CommandOutcome> | undefined)?.[name];
            return { receipt: receipt?.id !== previous?.id ? receipt : undefined, error };
          })()).then(async ({ receipt, error }) => {
            await ctx.ui.dialog.alert({ title: `${name}: ${receipt?.state ?? "unknown"}`,
              message: receipt ? `${receipt.text}\nReceipt: ${receipt.id}` : `${String(error ?? "No durable completion receipt is available.")}\nInspect before retrying. No replay was performed.` });
          });
        } catch (error) {
          await ctx.ui.dialog.alert({ title: `${name}: unknown`, message: `${String(error)}\nNo replay was performed.` });
        }
      },
    })), {
      id: "rings.command-results", title: "Inspect command outcomes", group: "Rings", palette: true as const,
      slash: { name: "rings-command-results" },
      run: async () => {
        const route = ctx.ui.router.current(); if (route.type !== "session") return;
        try {
          const session = await bounded(ctx.client.session.get({ sessionID: route.sessionID }));
          const outcomes = session.metadata?.commandOutcomes as Record<string, CommandOutcome> | undefined;
          await ctx.ui.dialog.alert({ title: "Command outcomes (no replay)", message: outcomes ?
            Object.values(outcomes).map(r => `${r.command}: ${r.state}\n${r.text}\nReceipt: ${r.id}\nOwning session: ${r.sessionID}\n${r.updatedAt}`).join("\n\n") :
            "No command outcome is recorded. Absence is not proof that an operation did not run." });
        } catch (error) {
          await ctx.ui.dialog.alert({ title: "Command outcomes unavailable", message: `${String(error)}\nDo not replay an unknown operation.` });
        }
      },
    }],
    bindings: [...names.map(name => `rings.command.${name}`), "rings.command-results"],
  }));
}
