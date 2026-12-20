/** Immutable packaging only. Never edits live config or persistent council data. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compareRelease, fileInventory, inspectPackage, packResult, readJSON, sha256, verifyRelease } from "./deployment.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const [action, ...args] = process.argv.slice(2);
const value = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const run = (bin, arguments_, options = {}) => execFileSync(bin, arguments_, { cwd: root, encoding: "utf8", timeout: 120000, maxBuffer: 32 * 1024 ** 2, ...options });
const save = (file, body) => writeFileSync(file, JSON.stringify(body, null, 2) + "\n", { mode: 0o600, flag: "wx" });
const source = () => {
  const files = run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
  return { head: run("git", ["rev-parse", "HEAD"]).trim(), dirty: !!run("git", ["status", "--porcelain"]).trim(), files: fileInventory(root, files) };
};
try {
  if (action === "prepare") {
    if (!value("--out")) throw new Error("Provide --out NEW_DIRECTORY");
    const out = resolve(value("--out"));
    mkdirSync(out, { mode: 0o700 });
    const before = source();
    save(join(out, "intent.json"), { action, started: new Date().toISOString(), source: before });
    // Verification is never inferred from an unrelated or stale run.
    let verification;
    try { verification = run("npm", ["run", "verify"], { timeout: 900000 }); }
    catch (error) {
      writeFileSync(join(out, "verify.log"), `${error.stdout ?? ""}\n${error.stderr ?? ""}`, { mode: 0o600 });
      throw new Error(`Verification failed; retained ${join(out, "verify.log")}`);
    }
    writeFileSync(join(out, "verify.log"), verification, { mode: 0o600 });
    const after = source();
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("Source changed during verification; no release accepted");
    const info = packResult(run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", out]));
    const pkg = inspectPackage(root);
    const manifest = {
      schema: 1, created: new Date().toISOString(), source: before, package: pkg,
      packageFiles: fileInventory(root, info.files.map(file => file.path)),
      archive: { filename: info.filename, sha256: sha256(readFileSync(join(out, info.filename))) },
      verification: { passed: true, command: "npm run verify", logSHA256: sha256(verification), node: process.version, npm: run("npm", ["--version"]).trim(), scope: "Repository tests and clean installed SDK package; separate native CLI and paid-model evidence are not implied" },
    };
    save(join(out, "release.json"), manifest);
    verifyRelease(out);
    console.log(JSON.stringify({ prepared: out, version: pkg.version, runtimeSHA256: pkg.runtime.sha256, archive: manifest.archive }, null, 2));
  } else if (action === "verify") {
    if (!value("--release")) throw new Error("Provide --release DIRECTORY [--installed PACKAGE]");
    const manifest = verifyRelease(resolve(value("--release")), value("--installed") && resolve(value("--installed")));
    console.log(JSON.stringify({ verified: true, version: manifest.package.version, installed: value("--installed") ?? null, archive: manifest.archive }, null, 2));
  } else if (action === "install") {
    if (!value("--release") || !value("--prefix") || !args.includes("--confirm"))
      throw new Error("Provide --release DIRECTORY --prefix NEW_DIRECTORY --confirm; no live selection or migration is performed");
    const release = resolve(value("--release")), prefix = resolve(value("--prefix"));
    const manifest = verifyRelease(release), installed = join(prefix, "node_modules/rings-of-power");
    if (existsSync(prefix)) {
      const receipt = join(prefix, "installation.json");
      if (!existsSync(receipt)) throw new Error("Prefix already exists without a completed receipt; inspect unknown outcome, do not replay installation");
      const prior = readJSON(receipt);
      if (prior.archiveSHA256 !== manifest.archive.sha256) throw new Error("Prefix belongs to another release");
      verifyRelease(release, installed);
      console.log(JSON.stringify({ alreadyInstalled: true, installed, version: manifest.package.version }));
    } else {
      mkdirSync(prefix, { mode: 0o700 });
      save(join(prefix, "install-intent.json"), { archiveSHA256: manifest.archive.sha256, release, started: new Date().toISOString() });
      try {
        const log = run("npm", ["install", "--prefix", prefix, "--ignore-scripts", "--no-audit", "--no-fund", join(release, manifest.archive.filename)]);
        writeFileSync(join(prefix, "install.log"), log, { mode: 0o600 });
      } catch (error) {
        writeFileSync(join(prefix, "install.log"), `${error.stdout ?? ""}\n${error.stderr ?? ""}`, { mode: 0o600 });
        throw new Error("Install did not finish successfully; inspect retained prefix before any further action");
      }
      verifyRelease(release, installed);
      if (compareRelease(manifest.package, inspectPackage(installed)).length) throw new Error("Installed runtime differs");
      const receipt = { installed, version: manifest.package.version, archiveSHA256: manifest.archive.sha256, completed: new Date().toISOString(), liveConfigurationChanged: false };
      save(join(prefix, "installation.json"), receipt);
      console.log(JSON.stringify(receipt, null, 2));
    }
  } else throw new Error("Use prepare --out NEW_DIRECTORY, verify --release DIRECTORY, or install --release DIRECTORY --prefix NEW_DIRECTORY --confirm");
} catch (error) { console.error(error.message); process.exitCode = 1; }
