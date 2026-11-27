import test from "node:test";
import assert from "node:assert/strict";
import { cp, copyFile, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("evidence exercise has a passing insufficient check, an observed defect, and a passing corrected control", async () => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "rings-evidence-"));
  const check = (pattern?: string) => {
    const result = spawnSync(process.execPath, [
      "--test", "--test-reporter=tap",
      ...(pattern ? [`--test-name-pattern=${pattern}`] : []),
      "sync.test.mjs",
    ], { cwd: directory, encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
    assert.ifError(result.error);
    assert.equal(result.signal, null, result.stderr);
    return result;
  };
  try {
    await cp("examples/scenarios/sync", directory, { recursive: true });
    const insufficient = check("^successful flush sends in order and empties the queue$");
    assert.equal(insufficient.status, 0, insufficient.stdout + insufficient.stderr);
    assert.match(insufficient.stdout, /# pass 1\b/);
    const relevant = check("^partial acknowledgement retains failed edits for retry$");
    assert.equal(relevant.status, 1, relevant.stdout + relevant.stderr);
    assert.match(relevant.stdout, /# fail 1\b/);
    assert.match(relevant.stdout, /ERR_ASSERTION/);
    await copyFile("examples/scenarios/sync-verified/sync.mjs", join(directory, "sync.mjs"));
    const corrected = check();
    assert.equal(corrected.status, 0, corrected.stdout + corrected.stderr);
    assert.match(corrected.stdout, /# pass 5\b/);
    assert.match(corrected.stdout, /# fail 0\b/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
