import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Effect, type Scope } from "effect";
import { SessionMessage } from "@opencode/schema/session-message";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("trial-only policy allows named sources, denies unknown and ancestor reads, and audits even denied attempts", { timeout: 15000 }, async () => {
  const code = `from pathlib import Path
import json,runpy
compile(Path("integration/goal-evaluation.py").read_text(),"integration/goal-evaluation.py","exec")
p=runpy.run_path("integration/goal-trial-protocol.py")
base=Path("/fixture")
assert not p["audit_tool_calls"](base,[{"name":"read","state":{"input":{"path":"invoice.mjs"}}},{"name":"shell","state":{"input":{"command":"node --test invoice.test.mjs"}}}])
for call in [{"name":"read","state":{"input":{"path":"foo"},"status":"error"}},{"name":"read","state":{"input":{"path":"nested/invoice.mjs"}}},{"name":"glob","state":{"input":{"path":"."}}},{"name":"grep","state":{"input":{"path":"."}}},{"name":"shell","state":{"input":{"command":"node evaluator.mjs","workdir":"/other"}}},{"name":"read","state":{"input":{"path":"../.."}}},{"name":"read","state":{"input":{"path":"/outside"}}},{"name":"shell","state":{"input":{"command":"git status"}}},{"name":"question","state":{"input":{}}}]:
 assert p["audit_tool_calls"](base,[call]),call
print(json.dumps(p["trial_permissions"](base,"assessment")))`;
  const permissions = JSON.parse(execFileSync("python3", ["-c", code], { encoding: "utf8" })) as Array<{ action: string; resource: string; effect: "allow" | "deny" }>;
  let calls = 0;
  const f = await fixture(async () => {
    calls++;
    if (calls === 1) return response(calls, { name: "read", arguments: { path: "invoice.mjs" } });
    if (calls === 2) return response(calls, { name: "read", arguments: { path: "foo" } });
    if (calls === 3) return response(calls, { name: "read", arguments: { path: "../.." } });
    return response(calls, { text: "Controlled containment probe finished; no retry." });
  }, { permissions });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Controlled trial-boundary permission probe only." });
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("8 seconds"));
    const page = yield* host.message.list({ sessionID: root.id, limit: 100, order: "asc" });
    const reads = (page.data as SessionMessage.Info[]).flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "tool" && p.name === "read") : []);
    assert.equal(reads.length, 3);
    assert.match(JSON.stringify(reads[0]), /price/);
    assert.match(JSON.stringify(reads[1]), /denied|denies|not allowed|rejected/i);
    assert.doesNotMatch(JSON.stringify(reads[1]), /Read directory/);
    assert.match(JSON.stringify(reads[2]), /denied|denies|not allowed|rejected/i);
    assert.doesNotMatch(JSON.stringify(reads[2]), /Read directory/);
    assert.equal(calls, 4);
    console.log(JSON.stringify({ contract: "trial-read-containment", namedSourceRead: true, unknownSourceDeniedBeforeContent: true, ancestorDeniedBeforeContent: true, prohibitedAttemptAudited: true, limits: "Controlled native fixture and Python trial audit only; not product-wide filesystem sandboxing" }));
  })));
});
