import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

export const sha256 = value => createHash("sha256").update(value).digest("hex");
export const readJSON = file => JSON.parse(readFileSync(file, "utf8"));

/** Remove JSONC comments and trailing commas without altering quoted strings. */
export function parseJSONC(text) {
  let clean = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (quoted) {
      clean += c;
      if (c === "\\") clean += text[++i] ?? "";
      else if (c === '"') quoted = false;
    } else if (c === '"') { quoted = true; clean += c; }
    else if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      clean += "\n";
    } else if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error("Unterminated JSONC comment");
      clean += " "; i = end + 1;
    } else clean += c;
  }
  let result = ""; quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      result += c;
      if (c === "\\") result += clean[++i] ?? "";
      else if (c === '"') quoted = false;
    } else if (c === '"') { quoted = true; result += c; }
    else if (c !== "," || !/^[\s]*[}\]]/.test(clean.slice(i + 1))) result += c;
  }
  return JSON.parse(result);
}

export function containedFile(root, name) {
  if (!name || isAbsolute(name) || name.includes("\\") || name.split("/").includes(".."))
    throw new Error("Unsafe manifest path");
  const file = resolve(root, name);
  if (!file.startsWith(resolve(root) + sep)) throw new Error("Manifest path escapes root");
  // Reject symlink ancestors as well as a symlink file.
  let cursor = resolve(root);
  for (const part of relative(cursor, file).split(sep)) {
    cursor = join(cursor, part);
    if (lstatSync(cursor).isSymbolicLink()) throw new Error("Symlink in release files");
  }
  return file;
}

export function fileInventory(root, names) {
  return Object.fromEntries([...names].sort().map(name => [name, sha256(readFileSync(containedFile(root, name)))]));
}

export function runtimeInventory(root) {
  const directory = join(root, "dist/src");
  const names = readdirSync(directory, { recursive: true })
    .filter(name => name.endsWith(".js")).map(name => `dist/src/${name.replaceAll(sep, "/")}`);
  if (!names.includes("dist/src/plugin.js")) throw new Error("Built Rings runtime missing");
  const files = fileInventory(root, names);
  return { sha256: sha256(JSON.stringify(files)), files };
}

export function inspectPackage(root) {
  const directory = realpathSync(root), pkg = readJSON(join(directory, "package.json"));
  return { directory, name: pkg.name, version: pkg.version, peers: pkg.peerDependencies ?? {}, runtime: runtimeInventory(directory) };
}

/** Version equality alone must not conceal unreleased or modified bytes. */
export function compareRelease(expected, observed) {
  const issues = [];
  if (expected.name !== observed.name) issues.push("package-name-mismatch");
  if (expected.version !== observed.version) issues.push("release-version-mismatch");
  if (expected.runtime.sha256 !== observed.runtime.sha256) issues.push("runtime-content-mismatch");
  if (JSON.stringify(Object.entries(expected.peers).sort()) !== JSON.stringify(Object.entries(observed.peers).sort()))
    issues.push("dependency-contract-mismatch");
  return issues;
}

export function dependencyInventory(root, peers) {
  const result = {};
  for (const [name, expected] of Object.entries(peers)) {
    if (!/^(?:@[\w.-]+\/)?[\w.-]+$/.test(name)) throw new Error("Unsafe dependency name");
    let cursor = realpathSync(root), found;
    while (true) {
      const manifest = join(cursor, "node_modules", name, "package.json");
      if (existsSync(manifest)) { found = { path: realpathSync(manifest), ...readJSON(manifest) }; break; }
      const parent = resolve(cursor, "..");
      if (parent === cursor) break;
      cursor = parent;
    }
    if (!found || found.name !== name || found.version !== expected)
      throw new Error(`Dependency mismatch: ${name}, expected ${expected}, found ${found?.version ?? "missing"}`);
    result[name] = { version: found.version, manifest: found.path };
  }
  return result;
}

export function packResult(stdout, name = "rings-of-power") {
  const value = JSON.parse(stdout);
  const result = Array.isArray(value) ? value.find(item => item.name === name) : value[name];
  if (!result?.filename || result.name !== name || !Array.isArray(result.files))
    throw new Error("npm pack did not identify the requested package");
  return result;
}

export function stableVersion(value) {
  const version = Array.isArray(value) && value.length === 1 ? value[0] : value;
  if (typeof version !== "string" || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version))
    throw new Error("Registry did not identify one stable version");
  return version;
}

export function discoverConfigs(roots) {
  const found = new Set(), errors = [];
  const maximumDepth = 64;
  const skip = new Set([".git", "node_modules", ".artifacts", ".cache", "dist", "build", "target", "coverage", "vendor", ".next"]);
  function walk(directory, depth = 0) {
    if (depth > maximumDepth) { errors.push({ path: directory, error: "depth-limit" }); return; }
    let entries;
    try { entries = readdirSync(directory, { withFileTypes: true }); }
    catch (error) { if (error.code !== "ENOENT") errors.push({ path: directory, error: error.code }); return; }
    for (const entry of entries) {
      const file = join(directory, entry.name);
      if (entry.isDirectory() && !skip.has(entry.name)) walk(file, depth + 1);
      else if (entry.isFile() && /^(opencode|cli)\.jsonc?$/.test(entry.name)) found.add(file);
    }
  }
  for (const root of roots) if (existsSync(root)) walk(resolve(root));
  return { files: [...found].sort(), errors, maximumDepth, excludedDirectoryNames: [...skip].sort() };
}

export const archivedConfig = file => /(?:^|\/)(?:backups?|examples|fixtures|tests?|regression-[^/]+)(?:\/|$)|backup-\d{8}/i.test(file);

export function verifyRelease(directory, installed) {
  const manifest = readJSON(join(directory, "release.json"));
  if (manifest.schema !== 1 || manifest.package.name !== "rings-of-power" || !manifest.verification?.passed)
    throw new Error("Unverified or unsupported release manifest");
  const archive = containedFile(directory, manifest.archive.filename);
  if (sha256(readFileSync(archive)) !== manifest.archive.sha256) throw new Error("Archive hash mismatch");
  if (manifest.verification.logSHA256 &&
    sha256(readFileSync(containedFile(directory, "verify.log"))) !== manifest.verification.logSHA256)
    throw new Error("Verification log hash mismatch");
  if (installed) {
    const actual = inspectPackage(installed);
    const issues = compareRelease(manifest.package, actual);
    if (issues.length) throw new Error(`Installed release mismatch: ${issues.join(", ")}`);
    for (const [name, hash] of Object.entries(manifest.packageFiles)) {
      if (sha256(readFileSync(containedFile(installed, name))) !== hash)
        throw new Error(`Installed package file mismatch: ${name}`);
    }
    dependencyInventory(installed, manifest.package.peers);
  }
  return manifest;
}
