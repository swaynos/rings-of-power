/** Read-only inspection. Never installs, reloads, migrates or invokes a model. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { archivedConfig, compareRelease, dependencyInventory, discoverConfigs, inspectPackage, parseJSONC, readJSON, stableVersion } from "./deployment.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const value = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const run = (bin, arguments_) => execFileSync(bin, arguments_, { encoding: "utf8", timeout: 20000, maxBuffer: 8 * 1024 ** 2 }).trim();
const report = { scope: "Rings/OpenCode integration, not unrelated applications; archived configs are reported but not deployment targets", checkedAt: new Date().toISOString(), issues: [], configurations: [] };
try {
  const expected = inspectPackage(root);
  report.expected = expected;
  report.dependencies = dependencyInventory(root, expected.peers);
  report.node = { version: process.version, executable: process.execPath };
  const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
  if (nodeMajor < 26 || nodeMajor === 26 && nodeMinor < 4) report.issues.push("unsupported-node-toolchain");
  report.npm = run("npm", ["--version"]);
  try {
    report.cli = run("opencode", ["--version"]);
    if (report.cli.replace(/^opencode v?/, "") !== expected.peers["@opencode/core"]) report.issues.push("cli-version-mismatch");
  } catch { report.issues.push("cli-unavailable"); }
  const roots = [join(homedir(), "Git"), join(homedir(), ".config/opencode"), join(homedir(), ".opencode"), join(homedir(), ".local/share/opencode/worktree")];
  if (value("--root")) roots.push(resolve(value("--root")));
  const discovered = discoverConfigs(roots);
  report.discovery = { roots, errors: discovered.errors, maximumDepth: discovered.maximumDepth, excludedDirectoryNames: discovered.excludedDirectoryNames };
  if (discovered.errors.length) report.issues.push("configuration-discovery-incomplete");
  for (const file of discovered.files) {
    try {
      const config = parseJSONC(readFileSync(file, "utf8"));
      const archived = archivedConfig(file);
      const entry = { path: file, archived, selections: [] };
      for (const plugin of config.plugins ?? []) {
        const name = typeof plugin === "string" ? plugin : plugin.package;
        if (typeof name !== "string" || !/rings-of-power/.test(name)) continue;
        if (name.startsWith("-")) { entry.selections.push({ disabled: name }); continue; }
        let local = name.startsWith("file:") ? fileURLToPath(name) : isAbsolute(name) ? name : resolve(dirname(file), name);
        const selection = { configured: name };
        // Options may contain credentials; expose only the known local store paths.
        if (typeof plugin === "object" && plugin.options?.statePath) selection.statePath = plugin.options.statePath;
        if (existsSync(join(local, "package.json"))) {
          try {
            selection.package = inspectPackage(local);
            selection.issues = compareRelease(expected, selection.package);
            if (selection.package.directory === expected.directory) selection.issues.push("mutable-checkout-selection");
          } catch {
            selection.issues = ["wrapper-or-unbuilt-package-requires-live-inspection"];
          }
        } else selection.issues = ["package-not-locally-resolved"];
        if (!archived && selection.issues.length) report.issues.push(`selection:${file}:${selection.issues.join(",")}`);
        entry.selections.push(selection);
      }
      if (entry.selections.length) report.configurations.push(entry);
    } catch { report.issues.push(`configuration-unreadable:${file}`); }
  }
  if (args.includes("--latest")) {
    report.upstream = {};
    const pkg = readJSON(join(root, "package.json"));
    for (const [name, pinned] of Object.entries(pkg.devDependencies)) {
      const metadata = stableVersion(JSON.parse(run("npm", ["view", name, "version", "--json", "--fetch-retries=0", "--fetch-timeout=10000"])));
      const item = { pinned, latest: metadata };
      if (pinned !== metadata) {
        const host = readJSON(report.dependencies["@opencode/core"].manifest);
        if (name === "effect" && host.dependencies?.effect === pinned)
          item.exception = `Required by OpenCode ${host.version}'s exact Effect contract; do not override the host`;
        else report.issues.push(`upstream-newer:${name}:${metadata}`);
      }
      report.upstream[name] = item;
    }
  }
  if (args.includes("--live")) {
    // status does not start a server. Refuse to let `api` silently start one.
    if (!/^https?:\/\//.test(run("opencode", ["service", "status"]))) throw new Error("No running shared service");
    const api = path => {
      const result = JSON.parse(run("opencode", ["api", "get", path]));
      return result?.data ?? result;
    };
    report.service = api("/api/info");
    if (report.service.version !== expected.peers["@opencode/core"]) report.issues.push("service-version-mismatch");
    if (!report.cli?.endsWith(report.service.version)) report.issues.push("cli-service-version-mismatch");
    const loaded = api("/api/debug/location");
    report.live = [];
    for (const location of loaded) {
      const query = `location%5Bdirectory%5D=${encodeURIComponent(location.directory)}`;
      const plugins = api(`/api/plugin?${query}`);
      const rings = plugins.filter(plugin => plugin.id === "rings-of-power" || plugin.id === "rings-of-power.project");
      const entry = { directory: location.directory, plugins: rings.map(plugin => ({ id: plugin.id, source: plugin.source, state: plugin.state })) };
      const active = rings.filter(plugin => plugin.state.status === "active");
      if (active.length !== 1) report.issues.push(`live-registration-count:${location.directory}:${active.length}`);
      for (const plugin of active) {
        try {
          const selected = inspectPackage(plugin.source.path);
          const mismatches = compareRelease(expected, selected);
          entry.runtime = selected;
          if (mismatches.length) report.issues.push(`live-content:${location.directory}:${mismatches.join(",")}`);
        } catch { report.issues.push(`live-runtime-unverified:${location.directory}`); }
      }
      if (active.length === 1) {
        try {
          const response = JSON.parse(run("opencode", ["api", "post", `/api/rpc/rings-of-power/doctor?${query}`, "--data", '{"input":{}}']));
          const text = (response.output ?? response.data?.output)?.text;
          if (typeof text !== "string") throw new Error("Missing Doctor report");
          entry.doctor = text;
          if (!/^## Rings Doctor: OK$/m.test(text)) report.issues.push(`live-doctor-issues:${location.directory}`);
          if (!/^Store writer epoch: 2$/m.test(text)) report.issues.push(`store-writer-unverified-or-outdated:${location.directory}`);
          if (!text.includes(`Release: ${expected.version}\n`)) report.issues.push(`doctor-release-mismatch:${location.directory}`);
        } catch { report.issues.push(`live-doctor-unavailable:${location.directory}`); }
      }
      report.live.push(entry);
    }
  } else report.limits = ["Live service and plugin scopes were not checked; on-disk inventory is not proof of loaded bytes"];
  if (!args.includes("--latest")) report.upstreamNotChecked = true;
  report.status = report.issues.length ? "DRIFT_OR_UNVERIFIED" : args.includes("--live") && args.includes("--latest") ? "CURRENT_WITH_DOCUMENTED_EXCEPTIONS" : "SCOPED_CHECK_PASSED";
} catch (error) { report.status = "INCOMPLETE"; report.issues.push(error.message); }
console.log(JSON.stringify(report, null, 2));
if (report.issues.length) process.exitCode = 2;
