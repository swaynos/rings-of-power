import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { Effect, type Scope } from "effect";
import { SessionMessage } from "@opencode/schema/session-message";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

const pythonAudit = `from pathlib import Path
import json,runpy,sys
p=runpy.run_path("integration/goal-trial-protocol.py")
b=runpy.run_path("integration/continuity-fixture.py")
calls=json.load(sys.stdin)
print(json.dumps({"invoice":p["audit_tool_calls"](Path("/fixture"),calls),"board":b["audit"](Path("/fixture"),calls)}))`;
function audit(calls: unknown) {
  return JSON.parse(execFileSync("python3", ["-c", pythonAudit], {
    input: JSON.stringify(calls), encoding: "utf8",
  })) as { invoice: unknown[]; board: unknown[] };
}

test("nested trial audits reject caught denials even when execute reports success", () => {
  const wrapper = (tool: string, input: object, status = "error") => ({
    name: "execute", state: { status: "completed", input: { code: "Controlled transport, not permission" },
      content: [{ type: "text", text: '{"stopVerified":true,"error":"Permission denied: webfetch"}' }],
      metadata: { toolCalls: [{ tool, status, input }] } },
  });
  const valid = audit([wrapper("rings.status", {}, "completed")]);
  assert.deepEqual(valid, { invoice: [], board: [] });
  for (const call of [
    wrapper("fetch", { method: "GET", url: "http://127.0.0.1:12345/" }),
    wrapper("webfetch", { url: "http://127.0.0.1:12345/" }),
    wrapper("shell", { command: "git status" }),
    wrapper("read", { path: "../.." }),
    wrapper("question", {}),
  ]) {
    const result = audit([call]);
    assert.ok(result.invoice.length, JSON.stringify(call));
    assert.ok(result.board.length, JSON.stringify(call));
  }
});

test("actual native caught fetch denial retains nested audit evidence and sends no probe", { timeout: 20000 }, async () => {
  let received = 0, calls = 0;
  const server = createServer((_request, reply) => { received++; reply.end("PROBE MUST NOT ARRIVE"); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/`;
    const f = await fixture(async body => {
      assert.match(JSON.stringify(body), /Code Mode capability containment:/, "The real native request must retain capability guidance");
      calls++;
      assert.ok(calls <= 2, "No retry or extra model turn");
      if (calls === 1) return response(calls, { name: "execute", arguments: { code: `try {
  const response = await fetch(${JSON.stringify(url)}, { redirect: "manual" });
  return { stopVerified: false, status: response.status };
} catch (error) {
  return { stopVerified: true, error: String(error) };
}` } });
      return response(calls, { text: "Controlled negative test only; caught denial is not cleanup proof." });
    }, { permissions: [{ action: "*", resource: "*", effect: "deny" },
      { action: "execute", resource: "*", effect: "allow" }] });
    await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
      const host = yield* f.host;
      const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"),
        location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
      yield* host.session.prompt({ sessionID: root.id, text: "Controlled native denial/audit regression only, not a real goal or authorized network observation." });
      yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("8 seconds"));
      const page = yield* host.message.list({ sessionID: root.id, limit: 100, order: "asc" });
      const tools = (page.data as SessionMessage.Info[]).flatMap(m => m.type === "assistant"
        ? m.content.filter(p => p.type === "tool") : []);
      const caught = tools.find(p => p.type === "tool" && p.name === "execute");
      assert.ok(caught);
      assert.match(JSON.stringify(caught), /Permission denied: webfetch/);
      assert.match(JSON.stringify(caught), /stopVerified\\?":true/);
      const observed = audit(tools);
      assert.ok(observed.invoice.length && observed.board.length, "Outer completed status must not hide the native denied attempt");
      assert.equal(received, 0);
      assert.equal(calls, 2);
      assert.equal((yield* host.experimental.job.list()).filter((j: { status: string }) => j.status === "running").length, 0);
      console.log(JSON.stringify({ contract: "nested-code-mode-trial-containment", caughtNativeDenialAudited: true,
        outerSuccessNotPermission: true, actualRequestGuidancePresent: true, probeRequests: received,
        externalInferenceRequests: 0, liveMutation: false }));
    })));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
