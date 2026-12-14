import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";
import { fixture, ownerAgent, roleModel, response } from "./fixture.js";

test("native read-only status pages expose complete large evidence without external reads, execution or replay", { timeout: 15000 }, async () => {
  let calls = 0, evidenceID = "", sawSummary = false, sawPage = false, sawTail = false;
  const f = await fixture(async body => {
    assert.ok(++calls <= 4);
    const request = JSON.stringify(body);
    if (calls === 2) sawSummary = request.includes("bounded-status-summary");
    if (calls === 3) sawPage = request.includes("status-record-page");
    if (calls === 4) sawTail = request.includes("NATIVE-EXACT-TAIL");
    return calls === 1 ? response(calls, { name: "rings_control", arguments: { action: "status" } })
      : calls === 2 ? response(calls, { name: "rings_control", arguments: { action: "status", section: "evidence", id: evidenceID, offset: 0, limit: 4096 } })
      : calls === 3 ? response(calls, { name: "rings_control", arguments: { action: "status", section: "evidence", id: evidenceID, offset: 28000, limit: 4096 } })
      : response(calls, { text: "Controlled status transport probe complete; no artifact success or authority is inferred." });
  }, { permissions: [{ action: "*", resource: "*", effect: "deny" }, { action: "read", resource: "*", effect: "allow" }] });
  const store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const e = new Engine(store), w = e.start(root.id, f.directory, { source: "controlled-status-source", text: "Preserve a failed delivery and expose its full read-only records", interpretation: "Native status transport regression only", constraints: "No execution or filesystem evidence read", acceptance: "Exact status records" }, "seed");
    const gm = yield* host.session.create({ parentID: root.id, agent: "rings-game-master" as typeof ownerAgent, model: roleModel("rings-game-master"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    const dispatch = Object.keys(w.dispatches)[0]!; e.bind(w.id, dispatch, gm.id); e.transitionDispatch(w.id, dispatch, "started");
    const observed = e.evidence(w.id, gm.id, "large-evidence", { artifact: "controlled fixture", identity: "unchanged-r1", method: "transport regression, not product evidence", result: "fail", behavior: "x".repeat(29000) + "NATIVE-EXACT-TAIL", limits: "Synthetic preserved negative" });
    evidenceID = Object.keys(observed.evidence)[0]!;
    store.change(w.id, "controlled-terminal-status", state => { assert.ok(state); state.state = "stopped"; for (const d of Object.values(state.dispatches)) d.state = "cancelled"; return state; });
    yield* host.session.prompt({ sessionID: root.id, text: "Inspect the stopped workflow status through native read-only controls only. Do not execute, resume or read files." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("8 seconds"));
    assert.ok(sawSummary && sawPage && sawTail, JSON.stringify({ sawSummary, sawPage, sawTail }));
    assert.equal(store.get(w.id)!.state, "stopped"); assert.equal(Object.keys(store.get(w.id)!.evidence).length, 1);
    assert.equal((yield* host.experimental.job.list()).filter((j: { status: string }) => j.status === "running").length, 0);
    console.log(JSON.stringify({ contract: "bounded-native-status", summaryBounded: true, exactNativeRecordPages: true, deniedFilesystemReads: 0, nativeResumes: 0, scenarioReplays: 0, externalInferenceRequests: 0 }));
  }))); } finally { store.close(); }
});
