/** Isolated same-process rehearsal. Never selects or restarts the user's service.
 * node dist/integration/hot-swap.js --candidate /absolute/candidate.tgz
 *   [--before /absolute/runtime/plugin.js|package] [--artifacts /absolute/run-dir]
 * Input may also be an already installed package directory OUTSIDE this repo.
 */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { createServer as tcpServer } from "node:net";
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, stat, symlink, writeFile } from "node:fs/promises";
import { openSync, closeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { fixtureTurnResponse } from "./responses.js";
import { isSupportedOpenCodeVersion } from "../src/plugin.js";

const execute = promisify(execFile);
const args = process.argv.slice(2);
const watcherOnly = args.includes("--watcher-only");
const projectPluginID = "rings-of-power.project";
const projectOverlay = args.includes("--project-overlay");
const option = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
assert.ok(option("--candidate"), "--candidate packed tarball or outside-repo installed package is required");
const repo = await realpath(process.cwd());
const artifacts = resolve(option("--artifacts") ?? join(repo, ".artifacts/cutover-rehearsal", `${Date.now()}-${randomUUID().slice(0, 6)}`));
await mkdir(artifacts, { recursive: true, mode: 0o700 });
assert.equal((await readdir(artifacts)).length, 0, "Choose a new or empty artifacts directory; existing evidence will not be overwritten");
const save = (name: string, data: unknown) => writeFile(join(artifacts, name), JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
const intents: unknown[] = [];
async function intent(action: string, data: unknown) { intents.push({ action, data, at: Date.now() }); await save("intents.json", intents); }
const scratch = await mkdtemp(join(await realpath(tmpdir()), "rings-hot-swap-"));
const project = join(scratch, "project"); const config = join(scratch, "config/opencode");
for (const path of [project, config, "home", "data", "state", "cache", "releases"].map(p => isAbsolute(p) ? p : join(scratch, p))) await mkdir(path, { recursive: true, mode: 0o700 });
const env: NodeJS.ProcessEnv = { HOME: join(scratch, "home"), OPENCODE_TEST_HOME: join(scratch, "home"), XDG_CONFIG_HOME: dirname(config), XDG_DATA_HOME: join(scratch, "data"), XDG_STATE_HOME: join(scratch, "state"), XDG_CACHE_HOME: join(scratch, "cache"), OPENCODE_CONFIG_DIR: config };
for (const key of ["PATH", "TMPDIR", "TERM", "LANG", "LC_ALL", "USER", "SHELL"]) if (process.env[key] !== undefined) env[key] = process.env[key];
const password = randomUUID() + randomUUID(); env.OPENCODE_PASSWORD = password;
const authorization = "Basic " + Buffer.from("opencode:" + password).toString("base64");
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
async function manifest(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  async function walk(path: string) { for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const file = join(path, entry.name); if (entry.isDirectory()) await walk(file); else if (entry.isFile()) files[relative(root, file)] = sha(await readFile(file));
  } }
  await walk(root); return files;
}
async function entry(path: string): Promise<string> {
  if ((await stat(path)).isFile()) return realpath(path);
  const pkg = join(path, "package.json");
  try { const p = JSON.parse(await readFile(pkg, "utf8")); return realpath(join(path, typeof p.exports?.["."] === "string" ? p.exports["."] : "dist/src/plugin.js")); }
  catch { return realpath(join(path, "plugin.js")); }
}
let candidate = await realpath(resolve(option("--candidate")!)); let archiveSHA: string | undefined;
if ((await stat(candidate)).isFile()) {
  archiveSHA = sha(await readFile(candidate)); const prefix = join(scratch, "releases", archiveSHA);
  await intent("install-exact-packed-candidate", { archive: candidate, sha256: archiveSHA, prefix });
  const installed = await execute("npm", ["install", "--prefix", prefix, "--ignore-scripts", "--no-audit", "--no-fund", candidate], { cwd: scratch, env, timeout: 90000, maxBuffer: 4e6 });
  await writeFile(join(artifacts, "install.log"), installed.stdout + installed.stderr, { mode: 0o600 });
  candidate = await realpath(join(prefix, "node_modules/rings-of-power"));
} else assert.ok(candidate !== repo && !candidate.startsWith(repo + "/"), "Installed candidate must be outside the source checkout");
const beforeEntry = await entry(resolve(option("--before") ?? ".artifacts/evaluation/current-implementation-1796691844732918000/0/evaluation-plugin/runtime"));
const afterEntry = await entry(candidate); assert.notEqual(beforeEntry, afterEntry);
const beforeFiles = await manifest(dirname(beforeEntry));
const candidateFiles = await manifest(candidate); const candidateSHA = sha(JSON.stringify(candidateFiles));
await save("candidate.json", { input: option("--candidate"), archiveSHA, installedPath: candidate, installedContentSHA: candidateSHA, beforeEntry, beforeRuntimeSHA: sha(JSON.stringify(beforeFiles)), beforeFiles, afterEntry, files: candidateFiles, scratch, artifacts, interimOnly: true });
const trace = join(artifacts, "scope-probes.jsonl"); await writeFile(trace, "", { mode: 0o600 });
const dependencyRoot = join(dirname(candidate), "effect");
const modules = (await stat(dependencyRoot).catch(() => undefined)) ? dirname(candidate) : join(repo, "node_modules");
async function wrapper(epoch: string, runtime: string): Promise<string> {
  const path = join(scratch, `${epoch}-plugin`); await mkdir(path, { mode: 0o700 });
  await symlink(modules, join(path, "node_modules"), "dir");
  await writeFile(join(path, "package.json"), JSON.stringify({ name: `rehearsal-${epoch}`, type: "module", exports: { ".": "./index.js" } }), { mode: 0o600 });
  const source = `import {Effect,Schema} from "effect";
import {Plugin} from "@opencode/plugin/effect";
import {Rpc} from "@opencode/plugin/rpc";
import {appendFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {buildPlugin} from ${JSON.stringify(pathToFileURL(runtime).href)};
const epoch=${JSON.stringify(epoch)}, runtime=${JSON.stringify(runtime)}, trace=${JSON.stringify(trace)};
const real=buildPlugin({statePath:${JSON.stringify(join(scratch, `store-${epoch}.sqlite`))}});
const contract=Rpc.define({id:"rings-hot-swap-probe",methods:{inspect:{input:{type:"object",properties:{},additionalProperties:false},output:{type:"object",additionalProperties:true}}},events:{}});
export default Plugin.define({id:${JSON.stringify(projectOverlay && epoch === "after" ? projectPluginID : "rings-of-power")},effect:ctx=>Effect.gen(function*(){
 const token=randomUUID();let ticks=0;let contexts=0;
 const emit=(kind,extra={})=>appendFileSync(trace,JSON.stringify({kind,epoch,token,pid:process.pid,runtime,location:ctx.location.directory,at:Date.now(),...extra})+"\\n");
 emit("load");yield* Effect.addFinalizer(()=>Effect.sync(()=>emit("finalize",{ticks,contexts})));
 yield* ctx.session.hook("title",event=>Effect.sync(()=>{event.result="Hot-swap rehearsal";}));
 yield* ctx.session.hook("context",event=>Effect.sync(()=>{contexts++;emit("context",{sessionID:event.sessionID,agent:event.agent,model:event.model});}));
 yield* ctx.rpc.register(contract,{inspect:()=>Effect.succeed({epoch,token,pid:process.pid,runtime,ticks,contexts})});
 yield* ctx.tool.transform(ed=>ed.add({name:"rehearsal_dispatch",description:"Fixture only: invoke the installed native subagent executor for depth proof.",input:Schema.Struct({agent:Schema.String}),execute:(input,c)=>Effect.gen(function*(){const native=(yield* ctx.tool.list()).find(t=>t.id==="subagent");if(!native)throw new Error("Native executor missing");return yield* native.execute({agent:input.agent,description:"Rehearsal native depth",prompt:"Read-only local depth proof; return without editing or Rings workflow."},c);})}));
 yield* Effect.gen(function*(){while(true){yield* Effect.sleep("100 millis");ticks++;emit("tick",{ticks});}}).pipe(Effect.forkIn(yield* Effect.scope));
 yield* real.effect(ctx);emit("ready");
})});`;
  await writeFile(join(path, "index.js"), source, { mode: 0o600 }); return path;
}
const oldPath = await wrapper("before", beforeEntry); const newPath = await wrapper("after", afterEntry);
const requests: Array<Record<string, unknown>> = []; let providerError: string | undefined;
let releaseContinuity: (() => void) | undefined;
let continuityRequests = 0;
const shellGate = join(scratch, "release-continuity-shell");
const provider = createServer(async (req, res) => { try {
  const chunks: Buffer[] = []; let size = 0; for await (const chunk of req) { size += chunk.length; assert.ok(size < 2e6); chunks.push(chunk); }
  const body = JSON.parse(Buffer.concat(chunks).toString()); assert.ok(requests.length < 100, "Unexpected local model loop");
  const outputs = (body.input ?? []).filter((i: { type?: string }) => i.type === "function_call_output");
  requests.push({ index: requests.length + 1, model: body.model, outputs, at: Date.now() });
  if (watcherOnly && JSON.stringify(body.input).includes("CONTINUITY_GATE")) {
    continuityRequests++;
    const index = requests.length;
    if (continuityRequests > 1) {
      const response = fixtureTurnResponse(index, { model: String(body.model), text: "CONTINUITY_COMPLETED" });
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer())); return;
    }
    // Keep the native request open across the plugin-only watcher replacement.
    // The response bytes are prepared now, not regenerated or retried later.
    const response = fixtureTurnResponse(index, { model: String(body.model), calls: [{ name: "read", arguments: { path: join(project, "continuity.txt") } }] });
    const bytes = Buffer.from(await response.arrayBuffer());
    releaseContinuity = () => { res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(bytes); };
    return;
  }
  const model = String(body.model); let agent: string | undefined;
  if (!outputs.length) { if (model.startsWith("root-")) agent = "depth-one"; if (model.startsWith("one-")) agent = "depth-two"; if (model.startsWith("two-")) agent = "depth-three"; }
  const response = fixtureTurnResponse(requests.length, { model, ...(agent ? { calls: [{ name: "rehearsal_dispatch", arguments: { agent } }] } : { text: model.startsWith("three-") ? "NATIVE_DEPTH_THREE_REACHED" : "Local scripted rehearsal complete." }) });
  res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
} catch (error) { providerError = String(error); res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { message: providerError } })); } });
await new Promise<void>((ok, fail) => { provider.once("error", fail); provider.listen(0, "127.0.0.1", ok); });
const address = provider.address(); assert.ok(address && typeof address === "object");
const providerPort = address.port;
const roles = ["rings-game-master", "rings-owner", "rings-worker", "rings-nenya", "rings-vilya", "rings-narya", "rings-wizard"];
const allow = [{ action: "*", resource: "*", effect: "allow" }];
function configuration(epoch: "before" | "after") {
  const modelIDs = ["keep-model", ...["root", "one", "two", "three"].flatMap(id => [`${id}-before`, `${id}-after`]), ...roles.map(role => `${role}-after`)];
  return { $schema: "https://opencode.ai/config.json", plugins: projectOverlay && epoch === "after" ? ["-rings-of-power", newPath] : [epoch === "before" ? oldPath : newPath], update: "disable", websearch: false, snapshots: false, warming: false, model: "counter/root-before", experimental: { subagent_depth: epoch === "before" ? 2 : 3 },
    policies: [{ action: "provider.use", resource: "*", effect: "deny" }, { action: "provider.use", resource: "counter", effect: "allow" }],
    providers: { counter: { package: "@opencode/ai/providers/openai-compatible/responses", settings: { baseURL: `http://127.0.0.1:${providerPort}/v1`, apiKey: "local-scripted-only", transport: "http" }, models: Object.fromEntries(modelIDs.map(id => [id, { capabilities: { tools: true } }])) } },
    agents: { build: { mode: "primary", model: `counter/root-${epoch}`, permissions: allow }, "ash-nazg": { mode: "primary", permissions: allow }, "unrelated-agent": { mode: "subagent", model: "counter/keep-model", description: "Preserve this unrelated configuration", permissions: allow },
      ...Object.fromEntries(["depth-one", "depth-two", "depth-three"].map((id, i) => [id, { mode: "subagent", model: `counter/${["one", "two", "three"][i]}-${epoch}`, permissions: allow }])),
      ...Object.fromEntries(roles.map(id => [id, { mode: "subagent", ...(epoch === "after" ? { model: `counter/${id}-after` } : {}), permissions: allow }])) } };
}
const beforeConfig = configuration("before"); const afterConfig = configuration("after");
assert.deepEqual(beforeConfig.providers, afterConfig.providers); assert.deepEqual(beforeConfig.policies, afterConfig.policies); assert.deepEqual(beforeConfig.agents["unrelated-agent"], afterConfig.agents["unrelated-agent"]);
const globalConfigFile = join(config, "opencode.json");
const globalConfigBytes = JSON.stringify(projectOverlay ? beforeConfig : {});
await writeFile(globalConfigFile, globalConfigBytes, { mode: 0o600 });
const unrelatedProject = join(scratch, "unrelated-project");
await mkdir(unrelatedProject);
const configFile = join(project, "opencode.json"); await writeFile(configFile, JSON.stringify(beforeConfig), { mode: 0o600 });
await save("config-before.json", beforeConfig); await save("config-after.json", afterConfig);
await Promise.all([project, unrelatedProject].map(directory => execute("git", ["init", "--quiet", directory], { env })));
const portProbe = tcpServer(); await new Promise<void>(ok => portProbe.listen(0, "127.0.0.1", ok)); const port = portProbe.address(); assert.ok(port && typeof port === "object"); const endpoint = `http://127.0.0.1:${port.port}`; await new Promise<void>(ok => portProbe.close(() => ok()));
const query = `location%5Bdirectory%5D=${encodeURIComponent(project)}`;
async function api(method: string, path: string, data?: unknown, tolerate = false): Promise<any> {
  const response = await fetch(endpoint + path, { method, headers: { authorization, ...(data === undefined ? {} : { "content-type": "application/json" }) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }), signal: AbortSignal.timeout(15000) });
  const raw = await response.text(); let value: any; try { value = raw ? JSON.parse(raw) : undefined; } catch { value = raw; }
  if (!tolerate) assert.ok(response.ok, `${method} ${path}: ${response.status} ${raw.slice(0, 900)}`);
  return tolerate ? { status: response.status, value } : value;
}
const data = (v: any) => v?.data ?? v;
async function until(label: string, condition: () => Promise<any>, budget = 30000): Promise<any> {
  const deadline = Date.now() + budget; let last: unknown;
  while (Date.now() < deadline) { try { const value = await condition(); if (value) return value; } catch (error) { last = String(error); } await new Promise(ok => setTimeout(ok, 100)); }
  throw new Error(`${label} readiness deadline: ${JSON.stringify(last)}`);
}
const probe = async () => { const value = await api("POST", `/api/rpc/rings-hot-swap-probe/inspect?${query}`, { input: {} }); return value.output ?? data(value); };
const traceRows = async () => (await readFile(trace, "utf8")).trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
let server: ChildProcess | undefined; let closed = false; let result: Record<string, unknown> = { passed: false, artifacts, scratch, endpoint };
let unrelatedProbeBefore: any;
let continuity: { sessionID: string; shellID: string; shellPID: number; completed?: boolean } | undefined;
async function snapshot(epoch: string) {
  const agents: Record<string, unknown> = {};
  for (const id of ["build", "unrelated-agent", ...roles]) agents[id] = data(await api("GET", `/api/agent/${id}?${query}`));
  const value = { info: await api("GET", "/api/info"), effectiveConfig: await api("GET", `/api/config?${query}`), plugins: await api("GET", `/api/plugin?${query}`), providers: await api("GET", `/api/provider?${query}`), commands: await api("GET", `/api/command?${query}`), agents, probe: await probe() };
  await save(`native-${epoch}.json`, value); return value;
}
async function turn(agent: string, label: string) {
  await intent("create-isolated-session", { agent, label });
  const session = data(await api("POST", "/api/session", { agent, title: label, location: { directory: project } }));
  await intent("prompt-once-no-automatic-retry", { sessionID: session.id, label });
  await api("POST", `/api/session/${session.id}/prompt`, { text: label });
  await api("POST", `/api/experimental/session/${session.id}/wait`);
  return session;
}
try {
  await intent("start-owned-isolated-serve", { endpoint, project, home: env.HOME });
  const log = openSync(join(artifacts, "server.log"), "a", 0o600);
  try { server = spawn("opencode", ["serve", "--hostname", "127.0.0.1", "--port", String(port.port)], { cwd: project, env, detached: true, stdio: ["ignore", log, log] }); } finally { closeSync(log); }
  server.once("exit", () => { closed = true; });
  await until("isolated service", () => api("GET", "/api/info"));
  await until("before plugin/RPC", async () => { const p = await probe(); return p.epoch === "before" && p.ticks >= 2 && p; });
  if (projectOverlay) {
    const q = `location%5Bdirectory%5D=${encodeURIComponent(unrelatedProject)}`;
    await save("native-unrelated-before.json", { plugins: await api("GET", `/api/plugin?${q}`), config: await api("GET", `/api/config?${q}`) });
    unrelatedProbeBefore = await until("unrelated global plugin RPC", async () => {
      const result = await api("POST", `/api/rpc/rings-hot-swap-probe/inspect?${q}`, { input: {} }, true);
      return result.status === 200 && result.value.output;
    });
    assert.equal(unrelatedProbeBefore.epoch, "before");
  }
  const initial = await snapshot("before"); assert.ok(isSupportedOpenCodeVersion(data(initial.info).version)); assert.deepEqual(data(initial.providers).map((p: any) => p.id), ["counter"]);
  for (const role of ["rings-game-master", "rings-nenya", "rings-vilya", "rings-narya"]) assert.equal((initial.agents[role] as any).model, undefined, `${role} unexpectedly had an explicit model before the swap`);
  const beforeStart = requests.length; const oldSession = await turn("build", "Before swap: native depth three must be denied at depth two");
  await until("before native family settled", async () => { const all = data(await api("GET", `/api/session?${query}`)); const rows = Array.isArray(all) ? all : []; return rows.some((s: any) => s.agent === "depth-two") && rows.every((s: any) => !s.time?.busy || s.time?.idle) && rows; });
  const rpcBefore = await api("POST", `/api/rpc/rings-of-power/council?${query}`, { input: { sessionID: oldSession.id } }, true);
  assert.equal(rpcBefore.status, 500); assert.equal(rpcBefore.value.type, "rpc.internal", "Original Rings RPC handler is not registered"); await save("rings-rpc-before.json", rpcBefore);
  const beforeRequests = requests.slice(beforeStart); assert.ok(beforeRequests.some(r => r.model === "two-before")); assert.ok(!beforeRequests.some(r => r.model === "three-before"));
  assert.match(JSON.stringify(beforeRequests), /Subagent depth limit reached \(2\)/);
  await save("depth-before.json", { root: oldSession.id, requests: beforeRequests });
  if (watcherOnly) {
    await writeFile(join(project, "continuity.txt"), "CONTINUITY_READ_SUCCEEDED\n");
    const session = data(await api("POST", "/api/session", { agent: "build", title: "Unrelated native continuity", location: { directory: project } }));
    await intent("hold-owned-unrelated-model-and-shell", { sessionID: session.id, shellGate });
    await api("POST", `/api/session/${session.id}/prompt`, { text: "CONTINUITY_GATE: return CONTINUITY_COMPLETED once released." });
    await until("unrelated model request held", async () => releaseContinuity !== undefined);
    const script = `const fs=require("node:fs");console.log("CONTINUITY_STARTED");const timer=setInterval(()=>{if(fs.existsSync(${JSON.stringify(shellGate)})){clearInterval(timer);console.log("CONTINUITY_COMPLETED");}},20);`;
    const shell = data(await api("POST", `/api/shell?${query}`, { command: `node -e '${script.replaceAll("'", "'\\''")}'`, timeout: 0 }));
    assert.ok(shell.id && shell.pid); continuity = { sessionID: session.id, shellID: shell.id, shellPID: shell.pid };
    assert.equal(shell.status, "running");
  }
  await intent("replace-only-isolated-project-config", { from: oldPath, to: newPath, depth: [2, 3], archiveSHA, candidateSHA });
  await writeFile(configFile + ".next", JSON.stringify(afterConfig), { mode: 0o600 }); await rename(configFile + ".next", configFile);
  // Watcher-only mode must not invalidate the entire location service graph.
  let reload: { status: number; value?: unknown } | undefined;
  if (!watcherOnly) {
    await intent("reload-location-once", { endpoint });
    reload = await api("POST", "/api/location/reload", undefined, true); await save("reload-response.json", reload);
  }
  const current = await until("new same-ID plugin scope", async () => { const p = await probe(); return p.epoch === "after" && p.ticks >= 3 && p; });
  if (reload) assert.equal(reload.status, 204, "The one explicit location reload did not return its expected acknowledgement");
  assert.equal(current.pid, initial.probe.pid, "Real server PID changed"); assert.equal(closed, false);
  if (continuity) {
    const shell = data(await api("GET", `/api/shell/${continuity.shellID}?${query}`));
    assert.equal(shell.pid, continuity.shellPID); assert.equal(shell.status, "running");
    assert.ok(data(await api("GET", "/api/session/active"))[continuity.sessionID], "Unrelated native request was interrupted by replacement");
    releaseContinuity!(); releaseContinuity = undefined;
    await writeFile(shellGate, "release\n");
    await api("POST", `/api/experimental/session/${continuity.sessionID}/wait`);
    const context = data(await api("GET", `/api/session/${continuity.sessionID}/context`));
    assert.ok(JSON.stringify(context).includes("CONTINUITY_COMPLETED"));
    assert.ok(JSON.stringify(context).includes("CONTINUITY_READ_SUCCEEDED"), "A tool from the pre-swap native model snapshot must execute successfully after replacement");
    assert.equal(continuityRequests, 2, "One original request plus one tool-result continuation; no retry");
    await until("original unrelated shell completes", async () => {
      const settled = data(await api("GET", `/api/shell/${continuity!.shellID}?${query}`));
      assert.equal(settled.pid, continuity!.shellPID); return settled.status === "exited" && settled;
    });
    const output = data(await api("GET", `/api/shell/${continuity.shellID}/output?${query}`));
    assert.match(output.output, /CONTINUITY_STARTED[\s\S]*CONTINUITY_COMPLETED/);
    continuity.completed = true; await save("unrelated-continuity.json", continuity);
  }
  const next = await snapshot("after"); assert.equal(data(next.info).version, data(initial.info).version); assert.deepEqual(data(next.providers).map((p: any) => p.id), ["counter"]);
  const plugins = data(next.plugins); const selectedID = projectOverlay ? projectPluginID : "rings-of-power";
  assert.equal(plugins.filter((p: any) => p.id === selectedID).length, 1);
  assert.equal(plugins.find((p: any) => p.id === selectedID).state.status, "active");
  if (projectOverlay) assert.ok(!plugins.some((p: any) => p.id === "rings-of-power" && p.state.status === "active"), "Inherited global plugin remains active beside the project wrapper");
  const commands = data(next.commands); assert.equal(commands.filter((c: any) => c.name === "rings-doctor").length, 1);
  assert.deepEqual(next.agents["unrelated-agent"], initial.agents["unrelated-agent"]);
  const effectiveProject = (snapshot: typeof initial) => data(snapshot.effectiveConfig).find((entry: any) => entry.path === configFile).info;
  assert.equal(effectiveProject(initial).experimental.subagent_depth, 2); assert.equal(effectiveProject(next).experimental.subagent_depth, 3);
  const unchangedConfig = (snapshot: typeof initial) => { const value = structuredClone(effectiveProject(snapshot)); delete value.plugins; delete value.experimental.subagent_depth; for (const role of ["build", "depth-one", "depth-two", "depth-three", ...roles]) delete value.agents[role].model; return value; };
  assert.deepEqual(unchangedConfig(next), unchangedConfig(initial), "Unrelated effective native configuration changed");
  for (const role of roles) assert.match(JSON.stringify(next.agents[role]), new RegExp(`${role}-after`));
  const afterStart = requests.length; const newSession = await turn("build", "After swap: native depth three must now be admitted");
  await until("after native depth three", async () => requests.slice(afterStart).some(r => r.model === "three-after"));
  for (const role of ["rings-game-master", "rings-nenya", "rings-vilya", "rings-narya"]) await turn(role, "Fresh session resolves the reloaded local model; no Rings work");
  const rpcAfter = await api("POST", `/api/rpc/rings-of-power/council?${query}`, { input: { sessionID: newSession.id } }, true);
  assert.equal(rpcAfter.status, 500); assert.equal(rpcAfter.value.type, "rpc.internal", "Replacement Rings RPC handler is not registered"); await save("rings-rpc-after.json", rpcAfter);
  assert.ok(requests.some(r => r.model === "root-after"));
  for (const role of ["rings-game-master", "rings-nenya", "rings-vilya", "rings-narya"]) assert.ok(requests.some(r => r.model === `${role}-after`));
  await until("new probe continues ticking after fresh turns", async () => { const p = await probe(); return p.token === current.token && p.ticks >= current.ticks + 3; });
  assert.equal(await readFile(globalConfigFile, "utf8"), globalConfigBytes, "Unrelated global configuration changed");
  if (projectOverlay) {
    const q = `location%5Bdirectory%5D=${encodeURIComponent(unrelatedProject)}`;
    const unchanged = (await api("POST", `/api/rpc/rings-hot-swap-probe/inspect?${q}`, { input: {} })).output;
    assert.equal(unchanged.token, unrelatedProbeBefore.token, "Project overlay replaced another location's plugin scope");
    assert.equal(unchanged.epoch, "before"); assert.equal(unchanged.runtime, beforeEntry);
    assert.equal(unchanged.pid, current.pid);
    await save("unrelated-location.json", { before: unrelatedProbeBefore, after: unchanged, globalConfigPreserved: true });
  }
  const rows = (await traceRows()).filter(r => r.location === project); const active = new Set<string>(); let maxActiveScopes = 0;
  for (const row of rows) { if (row.kind === "load") { active.add(row.token); maxActiveScopes = Math.max(maxActiveScopes, active.size); } if (row.kind === "finalize") active.delete(row.token); }
  assert.equal(maxActiveScopes, 1, "Plugin scopes overlapped during verified replacement");
  assert.deepEqual([...active], [current.token], "More than one plugin probe scope remains active");
  const oldTokens = rows.filter(r => r.epoch === "before" && r.kind === "load").map(r => r.token);
  assert.ok(oldTokens.length > 0 && oldTokens.every(token => rows.some(r => r.token === token && r.kind === "finalize")), "Old scope finalizers did not run");
  for (const token of oldTokens) {
    const finalized = rows.findIndex(r => r.token === token && r.kind === "finalize");
    assert.ok(rows.some(r => r.token === token && r.kind === "tick"), "Old timer probe never ticked");
    assert.ok(!rows.slice(finalized + 1).some(r => r.token === token && ["tick", "context"].includes(r.kind)), "Old timer/hook remained active after scope finalization");
  }
  assert.ok(rows.filter(r => r.token === current.token && r.kind === "tick").length >= 3);
  const newContext = rows.findIndex(r => r.kind === "context" && r.sessionID === newSession.id);
  assert.ok(newContext >= 0); assert.ok(rows.slice(newContext).filter(r => r.kind === "context").every(r => r.epoch === "after"), "Old context hook fired after the swap");
  assert.equal(providerError, undefined); assert.deepEqual(await manifest(candidate), candidateFiles, "Candidate bytes changed during rehearsal");
  assert.deepEqual(await manifest(dirname(beforeEntry)), beforeFiles, "Preserved before-runtime bytes changed during rehearsal");
  await save("depth-after.json", { root: newSession.id, requests: requests.slice(afterStart) });
  result = { ...result, passed: true, watcherOnly, projectOverlay, globalConfigPreserved: true, projectPluginID: projectOverlay ? projectPluginID : "rings-of-power", unrelatedLocationPreserved: projectOverlay, unrelatedContinuity: continuity, serverPIDBefore: initial.probe.pid, serverPIDAfter: current.pid, sameEndpoint: endpoint, originalSpawnPID: server.pid, beforeEntry, afterEntry, archiveSHA, candidateSHA, oldScopeFinalized: true, onlyCurrentProbeActive: true, ringsRPCRegisteredBeforeAndAfter: true, maxActiveScopes, oldTimerCeasedAfterFinalization: true, oldContextHookRemoved: true, nativeDepthBefore: "level three denied at limit two", nativeDepthAfter: "level three local model actually invoked", nativeModelsUpdated: true, unrelatedConfigPreserved: true, localModelRequests: requests.length, paidModelRequests: 0, finalCandidateAcceptance: false, limits: ["Isolated service only; no claim about the healthy shared service or live cutover", "Probe timer shares the original effect scope; production scheduler internals are not patched", "Rehearsal proves this exact input candidate, not later source or packages", watcherOnly ? "Watcher-only replacement; unrelated native model and shell span replacement" : "One explicit location reload is tested; watcher-only reload latency is not isolated", "No active legacy workflow or old coordination store is migrated"] };
} catch (error) {
  result.error = String(error); result.stack = error instanceof Error ? error.stack : undefined; process.exitCode = 1;
  await save("native-failure-state.json", { plugins: await api("GET", `/api/plugin?${query}`, undefined, true), config: await api("GET", `/api/config?${query}`, undefined, true) }).catch(() => {});
}
finally {
  releaseContinuity?.(); await writeFile(shellGate, "release\n");
  await save("model-requests.json", requests);
  if (server?.pid && !closed) { await intent("stop-only-owned-process-group", { pid: server.pid }); try { process.kill(-server.pid, "SIGTERM"); } catch {} await until("owned service exit", async () => closed, 5000).catch(async () => { try { process.kill(-server!.pid!, "SIGKILL"); } catch {} await until("owned service killed", async () => closed, 5000).catch(() => {}); }); }
  provider.closeAllConnections(); await new Promise<void>(ok => provider.close(() => ok()));
  const serverLog = join(artifacts, "server.log");
  const redacted = (await readFile(serverLog, "utf8").catch(() => "")).replace(/server password [^\r\n]+/gi, "server password [redacted]").replaceAll(password, "[redacted]");
  await writeFile(serverLog, redacted, { mode: 0o600 });
  if (server && !closed) { result.passed = false; result.cleanupError = "Owned serve process exit remains unconfirmed"; process.exitCode = 1; }
  result.cleanup = { isolatedServeExited: closed, localProviderClosed: !provider.listening, noSharedServiceCommand: true };
  await save("result.json", result); console.log(JSON.stringify(result, null, 2));
}
