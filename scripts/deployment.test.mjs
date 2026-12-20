import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archivedConfig, compareRelease, containedFile, dependencyInventory, discoverConfigs, fileInventory, inspectPackage, packResult, parseJSONC, sha256, stableVersion, verifyRelease } from "./deployment.mjs";

const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), "rings-deployment-test-"));
  mkdirSync(join(root, "dist/src"), { recursive: true });
  writeFileSync(join(root, "dist/src/plugin.js"), "export default 1;\n");
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "rings-of-power", version: "1.2.0", peerDependencies: { effect: "4.1.0" } }));
  mkdirSync(join(root, "node_modules/effect"), { recursive: true });
  writeFileSync(join(root, "node_modules/effect/package.json"), JSON.stringify({ name: "effect", version: "4.1.0" }));
  return root;
};

test("JSONC parsing preserves URLs, escapes and comma/bracket strings", () => {
  const text = '{// comment\n"url":"https://host/path/*not-comment*/","list":[1,2,], "text":", }", "quote":"\\\\\\"", /* block */ }';
  assert.deepEqual(parseJSONC(text), { url: "https://host/path/*not-comment*/", list: [1, 2], text: ", }", quote: '\\"' });
  assert.throws(() => parseJSONC("{/* missing"), /Unterminated/);
});
test("same release version cannot hide changed runtime bytes", () => {
  const root = fixture(), before = inspectPackage(root);
  assert.deepEqual(compareRelease(before, inspectPackage(root)), []);
  writeFileSync(join(root, "dist/src/plugin.js"), "export default 2;\n");
  assert.deepEqual(compareRelease(before, inspectPackage(root)), ["runtime-content-mismatch"]);
});
test("dependency contract and version drift are independent of runtime hashes", () => {
  const before = inspectPackage(fixture());
  assert.deepEqual(compareRelease(before, { ...before, version: "0.9.0", peers: { effect: "4.2.1" } }), ["release-version-mismatch", "dependency-contract-mismatch"]);
});
test("installed peer declarations cannot hide a wrong resolved dependency", () => {
  const root = fixture();
  assert.equal(dependencyInventory(root, { effect: "4.1.0" }).effect.version, "4.1.0");
  writeFileSync(join(root, "node_modules/effect/package.json"), JSON.stringify({ name: "effect", version: "4.2.1" }));
  assert.throws(() => dependencyInventory(root, { effect: "4.1.0" }), /Dependency mismatch/);
  assert.throws(() => dependencyInventory(root, { "../outside": "1" }), /Unsafe dependency/);
});
test("manifest paths cannot traverse roots or follow symlinks", () => {
  const root = fixture(), outside = fixture();
  for (const name of ["../escape", "/absolute", "nested/../../escape", "nested\\escape"])
    assert.throws(() => containedFile(root, name), /Unsafe|escapes/);
  symlinkSync(outside, join(root, "linked"));
  assert.throws(() => containedFile(root, "linked/package.json"), /Symlink/);
});
test("npm 11 and npm 12 package outputs identify the same archive", () => {
  const item = { name: "rings-of-power", filename: "rings-of-power-1.2.0.tgz", files: [] };
  assert.deepEqual(packResult(JSON.stringify([item])), item);
  assert.deepEqual(packResult(JSON.stringify({ "rings-of-power": item })), item);
  assert.throws(() => packResult("{}"), /identify/);
});
test("npm scalar and singleton-array versions agree, while prereleases and ambiguous results are refused", () => {
  assert.equal(stableVersion("2.6.5"), "2.6.5");
  assert.equal(stableVersion(["2.6.5"]), "2.6.5");
  for (const version of ["2.6.5-beta.1", "27.0.0-alpha.0.4.0", [], ["2.6.4", "2.6.5"], {}, null])
    assert.throws(() => stableVersion(version), /one stable version/);
});
test("config discovery reports archives but excludes dependency and artifact trees", () => {
  const root = fixture();
  for (const name of ["project", "backups/saved", "node_modules/dependency", ".artifacts/rehearsal", "target/generated"]) {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "opencode.jsonc"), "{}");
  }
  const result = discoverConfigs([root]);
  assert.equal(result.files.length, 2); assert.deepEqual(result.errors, []);
  assert.ok(result.excludedDirectoryNames.includes("target"));
  assert.equal(archivedConfig(join(root, "backups/saved/opencode.jsonc")), true);
  assert.equal(archivedConfig(join(root, "project/opencode.jsonc")), false);
});
test("release verification detects archive and installed file tampering", () => {
  const root = fixture(), release = mkdtempSync(join(tmpdir(), "rings-release-test-"));
  const archive = join(release, "package.tgz"); writeFileSync(archive, "fixture archive bytes");
  const manifest = { schema: 1, package: inspectPackage(root), packageFiles: fileInventory(root, ["package.json", "dist/src/plugin.js"]), archive: { filename: "package.tgz", sha256: sha256(readFileSync(archive)) }, verification: { passed: true } };
  writeFileSync(join(release, "release.json"), JSON.stringify(manifest));
  assert.equal(verifyRelease(release, root).schema, 1);
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "rings-of-power", version: "1.2.0", peerDependencies: { effect: "4.1.0" }, changed: true }));
  assert.throws(() => verifyRelease(release, root), /file mismatch/);
  writeFileSync(archive, "tampered");
  assert.throws(() => verifyRelease(release), /Archive hash/);
});
