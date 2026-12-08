import test from "node:test";
import assert from "node:assert/strict";
import { setupCouncil } from "../src/council-view.js";

test("council palette opens the current server-derived report without inference", async () => {
  const layers: Array<() => any> = []; const calls: unknown[] = [];
  const session = { id: "root", location: { directory: "/project" }, agent: "ash-nazg", metadata: { rings: { root: "root" }, ringsCouncil: "## Rings Council: active\nThree reviews" } };
  const ctx = {
    keymap: { layer: (value: () => any) => layers.push(value) },
    data: { session: { get: () => session, list: () => [session], status: () => "idle", sync: async (id: string) => { calls.push(["sync", id]); } } },
    client: { rpc: () => ({ council: async (input: unknown, options: unknown) => { calls.push({ input, options }); return { text: session.metadata.ringsCouncil }; } }) },
    ui: { router: { current: () => ({ type: "session", sessionID: "root" }) }, dialog: { select: async () => "status", alert: async (input: unknown) => { calls.push(input); } } },
  };
  setupCouncil(ctx as never);
  const command = layers.flatMap(f => f().commands).find(c => c.id === "rings.council");
  await command.run();
  assert.deepEqual(calls[0], { input: { sessionID: "root" }, options: { location: { directory: "/project" } } });
  assert.deepEqual(calls[1], { title: "Rings council", message: session.metadata.ringsCouncil });
});
