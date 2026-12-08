import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { council } from "../src/view.js";

test("the no-inference council report shows unavailable participation and unbound native obligations", () => {
  let clock = 0; const store = new Store(":memory:"); const engine = new Engine(store, () => clock, 10);
  try {
    const initial = engine.start("root", "/fixture", { source: "human", text: "Review a bounded result", interpretation: "Review", constraints: "No edits", acceptance: "Evidence-backed report" }, "start");
    const gm = Object.values(initial.dispatches)[0]!; engine.bind(initial.id, gm.id, "gm"); engine.transitionDispatch(initial.id, gm.id, "started");
    engine.plan(initial.id, "gm", "plan", "plan", "proposal-v1", "Read the source");
    store.change(initial.id, "observed-native-child", w => {
      const d = Object.values(w!.dispatches).find(d => d.actor === "nenya")!;
      d.state = "uncertain"; d.error = "Native admission receipt unknown"; d.observedSessions = ["observed-orphan"];
      w!.cancellations["observed-orphan"] = "unconfirmed"; return w!;
    });
    clock = 20; engine.expire(initial.id);
    const report = council(store.get(initial.id)!);
    assert.ok(report.includes("notification-unconfirmed"));
    assert.ok(report.includes("observed-orphan"));
    assert.ok(report.includes("unconfirmed"));
    assert.ok(report.includes("uncertain"));
    assert.ok(report.includes("## Rings Council: active"));
  } finally { store.close(); }
});


test("council concern acknowledgements identify the exact disposition proposal", () => {
  const store = new Store(":memory:"); const engine = new Engine(store);
  try {
    const w = engine.start("root", "/fixture", { source: "human", text: "Bounded review", interpretation: "Review", constraints: "No edit", acceptance: "Explicit tradeoff" }, "start");
    const gm = Object.values(w.dispatches)[0]!; engine.bind(w.id, gm.id, "gm"); engine.transitionDispatch(w.id, gm.id, "started");
    engine.plan(w.id, "gm", "plan", "plan", "proposal-v1", "Review the actual proposal");
    const d = Object.values(store.get(w.id)!.dispatches).find(d => d.actor === "nenya")!; engine.bind(w.id, d.id, "nenya"); engine.transitionDispatch(w.id, d.id, "started");
    const r = Object.values(store.get(w.id)!.reviews).find(r => r.perspective === "nenya")!;
    engine.reviewResult(w.id, "nenya", "review", r.id, "Explain the tradeoff", { property: "simplicity", claim: "One adapter", evidence: [], resolution: "State why required", reopen: "No demonstrated need" });
    const c = Object.values(store.get(w.id)!.concerns)[0]!;
    engine.dispose(w.id, "gm", "dispose", c.id, "tradeoff", "The boundary is required by the objective");
    assert.ok(council(store.get(w.id)!).includes("disposition proposal 1 acknowledgement: not received"));
  } finally { store.close(); }
});
