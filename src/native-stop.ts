import type { Plugin } from "@opencode/plugin/tui";

type SessionView = {
  readonly id: string;
  readonly parentID?: string;
  readonly agent?: string;
  readonly metadata?: Record<string, unknown>;
};

export function hasRunningDescendant(
  sessionID: string,
  sessions: readonly SessionView[],
  status: (sessionID: string) => string,
): boolean {
  const visited = new Set([sessionID]);
  const pending = [sessionID];
  while (pending.length) {
    const parent = pending.pop()!;
    for (const child of sessions) {
      if (child.parentID !== parent || visited.has(child.id)) continue;
      visited.add(child.id);
      if (status(child.id) === "running") return true;
      pending.push(child.id);
    }
  }
  return false;
}

export function setupNativeStop(ctx: Plugin.Context, now = Date.now) {
  let confirmation: { sessionID: string; until: number } | undefined;
  ctx.keymap.layer(() => ({
    // Native controls, including dialogs and active-session Stop, get the first chance.
    priority: -1,
    commands: [{
      // Reuse the configured native shortcut. Do not hard-code Escape.
      id: "session.interrupt",
      title: "Interrupt Rings workflow",
      run: (_input, event) => {
        const route = ctx.ui.router.current();
        if (route.type !== "session") {
          confirmation = undefined;
          return false;
        }
        const session = ctx.data.session.get(route.sessionID);
        if (!session || (session.agent !== "ash-nazg" && !session.metadata?.ringsControl)
          || ctx.data.session.status(session.id) !== "idle"
          || !hasRunningDescendant(session.id, ctx.data.session.list(), (id) => ctx.data.session.status(id))) {
          confirmation = undefined;
          return false;
        }
        const time = now();
        if (event && (!confirmation || confirmation.sessionID !== session.id || confirmation.until < time)) {
          confirmation = { sessionID: session.id, until: time + 1500 };
          ctx.ui.toast.show({
            message: "Press Stop again to cancel this workflow.",
            variant: "warning",
            duration: 1500,
          });
          return;
        }
        confirmation = undefined;
        return ctx.client.session.command({ sessionID: session.id, name: "rings-stop", text: "" })
          .catch(() => ctx.ui.toast.show({
            message: "Workflow cancellation failed. Use /rings-stop to retry.",
            variant: "error",
          }));
      },
    }],
    bindings: ["session.interrupt"],
  }));
}
