import test from "node:test";
import assert from "node:assert/strict";
import { link, mkdtemp, realpath, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { Workspace, validPath } from "../src/workspace.js";

const run = Effect.runPromise;
const temporary = async (name: string) => mkdtemp(join(await realpath(tmpdir()), `opencode-rings-${name}-`));

test("relative paths and write scope protect unrelated files", async () => {
  const root = await temporary("workspace");
  const workspace = new Workspace(root);
  for (const path of ["../secret", "/etc/passwd", ".opencode/config.json", ".git/config", ".env", ".env.local",
    "node_modules/file", ".rings-work/file", "a/../../b", "a//b", "a\\b", "a\0b"]) {
    assert.throws(() => validPath(path));
  }
  await assert.rejects(run(workspace.write("not-allowed", "x", [], null)), /scope/);
  await run(workspace.write("src/app.mjs", "export const a = 1;", ["src/app.mjs"], null));
  assert.match(await run(workspace.read("src/app.mjs")), /export/);
});

test("symlinks cannot redirect reads or writes", async () => {
  const root = await temporary("links");
  const workspace = new Workspace(root);
  await writeFile(join(root, "original.txt"), "Keep this work");
  await symlink(join(root, "original.txt"), join(root, "link"));
  await assert.rejects(run(workspace.read("link")));
  await assert.rejects(run(workspace.write("link", "Forbidden", ["link"], "unused")));
  assert.equal(await run(workspace.read("original.txt")), "Keep this work");
  await symlink(root, join(root, "directory-link"));
  await assert.rejects(run(workspace.read("directory-link/original.txt")), /Symlink/);
});

test("file limits and UTF-8 validation reject invalid input without truncating existing work", async () => {
  const root = await temporary("file-limits");
  const workspace = new Workspace(root);
  await writeFile(join(root, "app.mjs"), "Keep this work");
  await assert.rejects(run(workspace.write("app.mjs", "x".repeat(128001), ["app.mjs"], "unused")), /size limit/);
  assert.equal(await run(workspace.read("app.mjs")), "Keep this work");
  await writeFile(join(root, "large.txt"), "x".repeat(128001));
  await assert.rejects(run(workspace.read("large.txt")), /bounded.*regular file/);
  await writeFile(join(root, "app.mjs"), Buffer.from([0xff]));
  await assert.rejects(run(workspace.read("app.mjs")), /UTF-8/);
});

test("revision-checked writes and unique targeted edits preserve stale user work", async () => {
  const root = await temporary("revisions");
  const workspace = new Workspace(root);
  assert.deepEqual(await run(workspace.snapshot("new.txt")), { content: null, revision: null });
  const first = await run(workspace.write("new.txt", "one two", ["new.txt"], null));
  await assert.rejects(run(workspace.write("new.txt", "overwrite", ["new.txt"], null)), /EEXIST/);
  const second = await run(workspace.edit("new.txt", "one", "three", ["new.txt"], first.revision));
  assert.equal(await run(workspace.read("new.txt")), "three two");
  await assert.rejects(run(workspace.write("new.txt", "lost", ["new.txt"], first.revision)), /Stale/);
  await assert.rejects(run(workspace.edit("new.txt", "missing", "x", ["new.txt"], second.revision)), /exactly once/);
  const literal = await run(workspace.edit("new.txt", "three", "$& $$ $` $'", ["new.txt"], second.revision));
  assert.equal(await run(workspace.read("new.txt")), "$& $$ $` $' two");
  await assert.rejects(run(workspace.edit("new.txt", "$", "x", ["new.txt"], literal.revision)), /exactly once/);
  await writeFile(join(root, "new.txt"), "user's concurrent edit");
  await assert.rejects(run(workspace.write("new.txt", "lost", ["new.txt"], second.revision)), /Stale/);
  assert.equal(await run(workspace.read("new.txt")), "user's concurrent edit");
  await assert.rejects(run(workspace.write("missing/new.txt", "x", ["missing/new.txt"], second.revision)), /ENOENT/);
  await assert.rejects(stat(join(root, "missing")), /ENOENT/);
});

test("hard links and wildcard paths cannot widen file permissions", async () => {
  const root = await temporary("hardlinks");
  const workspace = new Workspace(root);
  await writeFile(join(root, "secret"), "private");
  await link(join(root, "secret"), join(root, "alias"));
  await assert.rejects(run(workspace.read("alias")), /single-link/);
  await assert.rejects(run(workspace.write("alias", "lost", ["alias"], "unused")), /single-link/);
  for (const path of ["src/*.ts", "src/?.ts"]) assert.throws(() => validPath(path), /exact/);
});
