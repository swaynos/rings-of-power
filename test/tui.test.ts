import test from "node:test";
import assert from "node:assert/strict";
import type { Plugin } from "@opencode/plugin/tui";
import { hasRunningDescendant, setupNativeStop } from "../src/native-stop.js";

type Layer = ReturnType<Parameters<Plugin.Context["keymap"]["layer"]>[0]>;

function fixture() {
  let layer!: Layer;
  let time = 100;
  let route: { type: "home" } | { type: "session"; sessionID: string } = { type: "session", sessionID: "owner" };
  const sessions = [
    { id: "owner", agent: "ash-nazg", parentID: undefined },
    { id: "child", agent: "rings-owner", parentID: "owner" },
    { id: "grandchild", agent: "rings-worker", parentID: "child" },
    { id: "other", agent: "build", parentID: undefined },
  ];
  const running = new Set(["grandchild"]);
  const commands: unknown[] = [];
  const notices: { message: string; variant: string }[] = [];
  let fail = false;
  const ctx = {
    keymap: { layer: (factory: () => Layer) => { layer = factory(); } },
    ui: { router: { current: () => route }, toast: { show: (notice: typeof notices[number]) => notices.push(notice) } },
    data: { session: {
      get: (id: string) => sessions.find((s) => s.id === id),
      list: () => sessions,
      status: (id: string) => running.has(id) ? "running" : "idle",
    } },
    client: { session: { command: async (input: unknown) => {
      commands.push(input);
      if (fail) throw new Error("Offline");
    } } },
  } as unknown as Plugin.Context;
  setupNativeStop(ctx, () => time);
  const run = (keyboard = true) => layer.commands![0]!.run(undefined,
    keyboard ? {} as Parameters<NonNullable<Layer["commands"]>[number]["run"]>[1] : undefined);
  return { layer, run, commands, notices, sessions, running,
    advance: (ms: number) => { time += ms; }, fail: () => { fail = true; },
    navigate: (next: typeof route) => { route = next; } };
}

test("native Stop bridge reuses the configured binding below native input controls", () => {
  const f = fixture();
  assert.equal(f.layer.priority, -1);
  assert.equal(f.layer.mode, undefined);
  assert.deepEqual(f.layer.bindings, ["session.interrupt"]);
  assert.equal(f.layer.commands![0]!.id, "session.interrupt");
  assert.equal(f.layer.commands![0]!.bind, undefined);
});

test("two presses stop only the selected idle workflow, including a running grandchild", async () => {
  const f = fixture();
  f.run();
  assert.equal(f.commands.length, 0);
  assert.match(f.notices[0]!.message, /again/);
  f.advance(400);
  await f.run();
  assert.deepEqual(f.commands, [{ sessionID: "owner", name: "rings-stop", text: "" }]);
});

test("active sessions, non-Rings sessions, home, and completed workflows fall through", () => {
  for (const state of ["active", "other", "home", "finished"]) {
    const f = fixture();
    if (state === "active") f.running.add("owner");
    if (state === "other") f.navigate({ type: "session", sessionID: "other" });
    if (state === "home") f.navigate({ type: "home" });
    if (state === "finished") f.running.clear();
    assert.equal(f.run(), false, state);
    assert.equal(f.run(), false, state);
    assert.equal(f.commands.length, 0, state);
  }
});

test("confirmation expires and cannot transfer to another session", () => {
  const f = fixture();
  f.run();
  f.advance(1600);
  f.run();
  assert.equal(f.commands.length, 0);
  f.navigate({ type: "session", sessionID: "other" });
  assert.equal(f.run(), false);
  f.navigate({ type: "session", sessionID: "owner" });
  f.run();
  assert.equal(f.commands.length, 0);
});

test("a failed cancellation reports the fallback without retrying", async () => {
  const f = fixture();
  f.fail();
  f.run();
  await f.run();
  assert.equal(f.commands.length, 1);
  assert.match(f.notices.at(-1)!.message, /failed.*rings-stop/);
});

test("descendant discovery excludes siblings and terminates on cycles", () => {
  assert.equal(hasRunningDescendant("a", [
    { id: "a", parentID: "b" }, { id: "b", parentID: "a" }, { id: "c" },
  ], (id) => id === "c" ? "running" : "idle"), false);
});
