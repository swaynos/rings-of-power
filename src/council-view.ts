import type { Plugin } from "@opencode/plugin/tui";
import { Council } from "./rpc.js";

export function setupCouncil(ctx: Plugin.Context): void {
    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "rings.council", title: "Inspect Rings council", group: "Rings", palette: true, slash: { name: "rings-council" },
        run: async () => {
          const route = ctx.ui.router.current(); if (route.type !== "session") return;
          const current = ctx.data.session.get(route.sessionID);
          const rings = current?.metadata?.rings as { root?: string; workflow?: string } | undefined;
          const root = rings?.root ?? route.sessionID;
          const members = ctx.data.session.list().filter(s => (s.metadata?.rings as { root?: string } | undefined)?.root === root);
          const selected = await ctx.ui.dialog.select({ title: "Rings council", options: [
            { title: "Show outcomes, reviews, concerns, and evidence", value: "status", description: "No model call" },
            ...members.map(s => ({ title: s.title ?? s.agent ?? s.id, value: s.id, description: `${s.agent ?? "actor"} · ${ctx.data.session.status(s.id)}` })),
          ] });
          if (selected === "status") {
            const location = ctx.data.session.get(root)?.location ?? ctx.location ?? ctx.data.location.default();
            try {
              const report = await ctx.client.rpc(Council).council({ sessionID: root }, { location }) as { text: string };
              await ctx.ui.dialog.alert({ title: "Rings council", message: report.text });
            } catch (error) {
              await ctx.ui.dialog.alert({ title: "Council unavailable", message: `The current council could not be read. Run /rings-doctor. ${String(error)}` });
            }
          }
          else if (selected) ctx.ui.router.navigate({ type: "session", sessionID: selected });
        },
      }, { id: "rings.doctor", title: "Run Rings doctor", group: "Rings", palette: true, slash: { name: "rings-doctor" },
        run: async () => {
          const route = ctx.ui.router.current();
          const sessionID = route.type === "session" ? route.sessionID : undefined;
          const location = (sessionID ? ctx.data.session.get(sessionID)?.location : undefined) ?? ctx.location ?? ctx.data.location.default();
          try {
            const report = await ctx.client.rpc(Council).doctor(sessionID ? { sessionID } : {}, { location }) as { text: string };
            await ctx.ui.dialog.alert({ title: "Rings doctor", message: report.text });
          } catch (error) {
            await ctx.ui.dialog.alert({ title: "Rings doctor unavailable", message: String(error) });
          }
        },
      }],
      bindings: ["rings.council", "rings.doctor"],
    }));
}
