import test from "node:test";
import assert from "node:assert/strict";
import { instructions } from "../src/roles.js";

test("isolated component guidance supplies the reporting path without forbidden integration-binding discovery", () => {
  for (const role of ["rings-worker", "rings-wizard"]) {
    const text = instructions[role]!;
    assert.match(text, /Source-isolated component reporting:/, role);
    assert.match(text, /no need to discover the root candidate or requirement versions/, role);
    assert.match(text, /Do not query shared status.*integration bindings/i, role);
    assert.match(text, /fresh component evidence WITHOUT goal claims/, role);
    assert.match(text, /actual component or capture revision/, role);
    assert.match(text, /GM.*fresh integrated requirement claims after assignment acceptance/, role);
    assert.match(text, /cannot finish a recovery or satisfy the root objective/, role);
    assert.match(text, /Explicit tool restrictions and current native authority remain binding/, role);
    assert.doesNotMatch(text, /\b(?:raw-a|raw-b|beacon-a|render-a|bid-x|creative-k)\b/, role);
  }
});
