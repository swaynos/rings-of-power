import test from "node:test";
import assert from "node:assert/strict";
import { chain, parseTurn } from "./chain.js";

test("chain records assertion failures, extra turns, and unconsumed scripted turns", async () => {
  const makeRequest = (model: string, userText: string) => {
    const body = {
      model,
      input: [{ type: "message", role: "user", content: [{ type: "input_text", text: userText }] }],
      tools: [],
    };
    return {
      body,
      request: new Request("http://fixture.invalid/v1/responses", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    };
  };

  // 1. expect() failure is recorded and surfaced by assertComplete()
  const expectScript = chain({
    "ash-nazg": [
      {
        expect: ({ firstUserText }) => assert.match(firstUserText, /missing phrase/),
        text: "ok",
      },
    ],
  });
  const req1 = makeRequest("ash-nazg", "actual prompt");
  await assert.rejects(expectScript.fetch(req1.body, req1.request), /\[ash-nazg turn #1\]/);
  assert.equal(expectScript.errors.length, 1);
  assert.throws(() => expectScript.assertComplete(), /\[ash-nazg turn #1\]/);

  // 2. extra turn beyond scripted steps throws and fails assertComplete()
  const extraScript = chain({
    "ash-nazg": [{ text: "first only" }],
  });
  const req2a = makeRequest("ash-nazg", "turn 1");
  const req2b = makeRequest("ash-nazg", "turn 2");
  await extraScript.fetch(req2a.body, req2a.request);
  await assert.rejects(extraScript.fetch(req2b.body, req2b.request), /Unexpected extra turn #2 for actor "ash-nazg"/);
  assert.throws(() => extraScript.assertComplete(), /Unexpected extra turn #2 for actor "ash-nazg"/);

  // 3. unconsumed turns fail assertComplete()
  const unconsumedScript = chain({
    "ash-nazg": [{ text: "step 1" }, { text: "step 2" }],
  });
  const req3 = makeRequest("ash-nazg", "turn 1");
  await unconsumedScript.fetch(req3.body, req3.request);
  assert.deepEqual(unconsumedScript.remaining(), [{ actor: "ash-nazg", remaining: 1 }]);
  assert.throws(() => unconsumedScript.assertComplete(), /Unconsumed scripted turns: ash-nazg \(1 left\)/);
});

test("native fixture assertions identify the exact call output rather than a passing historical result", () => {
  const body = {
    model: "rings-game-master",
    input: [
      { type: "message", role: "user", content: [{ type: "input_text", text: "Recheck the integrated result" }] },
      { type: "function_call_output", call_id: "earlier-worker-check", output: "# pass 4\n# fail 0\n" },
      { type: "function_call_output", call_id: "fresh-gm-check", output: [{ type: "text", text: "# pass 2\n# fail 2\n" }] },
      { type: "message", role: "user", content: [{ type: "input_text", text: "[internal] another queued status notice" }] },
    ],
    tools: [],
  };
  const request = new Request("http://fixture.invalid/v1/responses", { method: "POST", body: JSON.stringify(body) });
  const turn = parseTurn(body, request);
  assert.equal(turn.lastToolOutputs.length, 0, "A queued message does not make historical output the latest tool result");
  assert.equal(turn.toolOutputs.find(o => o.call_id === "fresh-gm-check")!.output, "# pass 2\n# fail 2\n");
  assert.doesNotMatch(turn.toolOutputs.find(o => o.call_id === "fresh-gm-check")!.output, /fail 0/);
  assert.equal(turn.toolOutputs.find(o => o.call_id === "never-executed"), undefined);
});
