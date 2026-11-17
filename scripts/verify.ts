import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, readdir, writeFile, stat } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import assert from "node:assert/strict";

const execute = promisify(execFile);
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const files: string[] = [];
async function collect(path: string) {
  if ((await stat(path)).isDirectory()) {
    for (const child of (await readdir(path)).sort()) await collect(join(path, child));
  } else files.push(path);
}
for (const path of ["src", "test", "integration", "scripts", "docs", "examples", "README.md", "package.json", "package-lock.json", "tsconfig.json", ".gitignore"]) await collect(path);
const hashes = await Promise.all(files.sort().map(async (path) => ({ path, sha256: hash(await readFile(path)) })));
const sourceDigest = hash(JSON.stringify(hashes));
const docs = files.filter((path) => path.endsWith(".md") && !path.includes("/reference/"));
const errors: string[] = [];
for (const path of docs) {
  const text = await readFile(path, "utf8");
  for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1]!;
    if (/^[a-z]+:\/\//i.test(target) || target.startsWith("mailto:")) continue;
    const [file, anchor] = target.split("#");
    const destination = file ? resolve(dirname(path), file) : resolve(path);
    try {
      const content = await readFile(destination, "utf8");
      if (anchor) {
        const headings = content.split("\n").filter((line) => /^#{1,6} /.test(line))
          .map((line) => line.replace(/^#+ /, "").toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-"));
        if (!headings.includes(anchor)) errors.push(`${path}: missing anchor ${target}`);
      }
    } catch { errors.push(`${path}: missing local link ${target}`); }
  }
}
const original = await execute("git", ["show", "HEAD:docs/reference/original-architecture.md"], { encoding: "buffer" });
assert.deepEqual(await readFile("docs/reference/original-architecture.md"), original.stdout, "Historical source changed");
assert.deepEqual(errors, [], JSON.stringify(errors));
const results: Array<Record<string, unknown>> = [];
for (const suite of ["test", "integration"]) {
  const paths = files.filter((path) => path.startsWith(`${suite}/`) && path.endsWith(".test.ts"))
    .sort().map((path) => `dist/${path.replace(/\.ts$/, ".js")}`);
  const args = ["--test", "--test-concurrency=1", "--test-reporter=tap", ...paths];
  const started = Date.now();
  try {
    const result = await execute(process.execPath, args, { timeout: 180000, maxBuffer: 4_000_000 });
    results.push({
      suite, passed: true, durationMs: Date.now() - started,
      tests: Number(/^# tests (\d+)/m.exec(result.stdout)?.[1]),
      pass: Number(/^# pass (\d+)/m.exec(result.stdout)?.[1]),
      fail: Number(/^# fail (\d+)/m.exec(result.stdout)?.[1]),
      stdout: result.stdout, stderr: result.stderr,
    });
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    results.push({ suite, passed: false, stdout: failure.stdout, stderr: failure.stderr, error: String(error) });
  }
}
if (process.argv.includes("--shared-smoke")) {
  try {
    const result = await execute(process.execPath, ["dist/integration/shared-smoke.js"], { timeout: 120000 });
    results.push({ suite: "shared-smoke", passed: true, observation: JSON.parse(result.stdout) });
  } catch (error) { results.push({ suite: "shared-smoke", passed: false, error: String(error) }); }
}
const passed = results.every((r) => r.passed === true);
const report = {
  version: 1, at: new Date().toISOString(), sourceDigest, hashes,
  environment: { platform: process.platform, architecture: process.arch, node: process.version, opencodeContract: "2.3.0", effect: "4.1.0" },
  documentation: { passed: true, historicalSourceUnchanged: true },
  passed, results,
  releaseAccepted: false,
  limitations: ["Scripted local provider, not AI judgment", "No paid trials", "See docs/implementation-status.md"],
};
await mkdir(".artifacts", { recursive: true, mode: 0o700 });
const path = `.artifacts/verification-${randomUUID()}.json`;
await writeFile(path, JSON.stringify(report, null, 2), { flag: "wx", mode: 0o600 });
assert.ok((await stat(path)).size > 0);
console.log(JSON.stringify({ path, passed, sourceDigest, results: results.map(({ stdout, stderr, ...summary }) => summary) }, null, 2));
if (!passed) process.exitCode = 1;
