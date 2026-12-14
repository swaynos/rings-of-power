import test from "node:test";
import assert from "node:assert/strict";
import { instructions } from "../src/roles.js";

test("Code Mode guidance preserves nested capability permissions and rejects denial-as-absence", () => {
  for (const [role, text] of Object.entries(instructions)) {
    assert.match(text, /Code Mode capability containment:/, role);
    assert.match(text, /execute is a transport, not authorization for nested capabilities/, role);
    assert.match(text, /Never probe a denied or unlisted capability/, role);
    assert.match(text, /named-source or commands-only scope/, role);
    assert.match(text, /do not add fetch\/webfetch, network probes/, role);
    assert.match(text, /use only already permitted verification methods/, role);
    assert.match(text, /keep the required gate unverified/, role);
    assert.match(text, /permission denial.*does not prove.*absence/, role);
    assert.match(text, /catch block is not a successful negative observation/, role);
    assert.match(text, /separately confirmed process exit supports that process observation only/, role);
    assert.doesNotMatch(text, /127\.0\.0\.1:51254|beacon-a|raw-a|render-a/, role);
  }
});
