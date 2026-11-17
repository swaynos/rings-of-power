import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { Workspace, validPath } from "../src/workspace.js";

const run = Effect.runPromise;

test("relative paths and write scope protect unrelated files", async () => {
  const root = await mkdtemp("/tmp/opencode/rings-workspace-");
  const workspace = new Workspace(root);
  for (const path of ["../secret", "/etc/passwd", ".opencode/config.json", ".git/config", ".env", ".env.local",
    "node_modules/file", ".rings-work/file", "a/../../b", "a//b", "a\\b", "a\0b"]) {
    assert.throws(() => validPath(path));
  }
  await assert.rejects(run(workspace.write("not-allowed", "x", [])), /scope/);
  await run(workspace.write("src/app.mjs", "export const a = 1;", ["src/app.mjs"]));
  assert.match(await run(workspace.read("src/app.mjs")), /export/);
});

test("symlinks cannot redirect reads or writes", async () => {
  const root = await mkdtemp("/tmp/opencode/rings-links-");
  const workspace = new Workspace(root);
  await writeFile(join(root, "original.txt"), "Keep this work");
  await symlink(join(root, "original.txt"), join(root, "link"));
  await assert.rejects(run(workspace.read("link")));
  await assert.rejects(run(workspace.write("link", "Forbidden", ["link"])));
  assert.equal(await run(workspace.read("original.txt")), "Keep this work");
  await symlink(root, join(root, "directory-link"));
  await assert.rejects(run(workspace.read("directory-link/original.txt")), /Symlink/);
});

test("file limits and UTF-8 validation reject invalid input without truncating existing work", async () => {
  const root = await mkdtemp("/tmp/opencode/rings-file-limits-");
  const workspace = new Workspace(root);
  await writeFile(join(root, "app.mjs"), "Keep this work");
  await assert.rejects(run(workspace.write("app.mjs", "x".repeat(128001), ["app.mjs"])), /size limit/);
  assert.equal(await run(workspace.read("app.mjs")), "Keep this work");
  await writeFile(join(root, "large.txt"), "x".repeat(128001));
  await assert.rejects(run(workspace.read("large.txt")), /bounded regular file/);
  await writeFile(join(root, "app.mjs"), Buffer.from([0xff]));
  await assert.rejects(run(workspace.read("app.mjs")), /UTF-8/);
});
