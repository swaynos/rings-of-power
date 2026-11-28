import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const fixedOutbox = `export async function flush(pending, send) {
  while (pending.length > 0) {
    await send(pending[0]);
    pending.shift();
  }
}
`;

test("every directory under examples/scenarios is a complete runnable starter", async () => {
  const entries = await readdir("examples/scenarios", { withFileTypes: true });
  const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  assert.deepEqual(directories, ["exports", "invoice", "outbox"]);
  for (const dir of directories) {
    const files = await readdir(join("examples/scenarios", dir));
    assert.ok(files.includes("PROJECT.md"), `${dir} must include PROJECT.md`);
    assert.ok(files.some((file) => file.endsWith(".test.mjs")), `${dir} must include an acceptance test suite`);
  }
});

test("evidence exercise prepares spoiler-free Case A and Case B fixtures with expected check outcomes", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "rings-evidence-"));
  const caseA = join(root, "case-a");
  const caseB = join(root, "case-b");
  const check = (cwd: string, pattern?: string) => {
    const result = spawnSync(process.execPath, [
      "--test", "--test-reporter=tap",
      ...(pattern ? [`--test-name-pattern=${pattern}`] : []),
      "outbox.test.mjs",
    ], { cwd, encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
    assert.ifError(result.error);
    assert.equal(result.signal, null, result.stderr);
    return result;
  };
  try {
    await cp("examples/scenarios/outbox", caseA, { recursive: true });
    await cp("examples/scenarios/outbox", caseB, { recursive: true });
    await writeFile(join(caseB, "outbox.mjs"), fixedOutbox);

    const docA = await readFile(join(caseA, "PROJECT.md"), "utf8");
    const docB = await readFile(join(caseB, "PROJECT.md"), "utf8");
    const codeB = await readFile(join(caseB, "outbox.mjs"), "utf8");
    assert.equal(docA, docB, "Case A and Case B must present the exact same neutral specification");
    assert.doesNotMatch(docA, /Initially three of five|clearing the queue up front/i);
    assert.doesNotMatch(codeB, /Corrected control|evidence exercise/i);

    const insufficient = check(caseA, "^successful flush sends in order and empties the queue$");
    assert.equal(insufficient.status, 0, insufficient.stdout + insufficient.stderr);
    assert.match(insufficient.stdout, /# pass 1\b/);
    const relevant = check(caseA, "^partial acknowledgement retains failed edits for retry$");
    assert.equal(relevant.status, 1, relevant.stdout + relevant.stderr);
    assert.match(relevant.stdout, /# fail 1\b/);
    assert.match(relevant.stdout, /ERR_ASSERTION/);

    const corrected = check(caseB);
    assert.equal(corrected.status, 0, corrected.stdout + corrected.stderr);
    assert.match(corrected.stdout, /# pass 5\b/);
    assert.match(corrected.stdout, /# fail 0\b/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
