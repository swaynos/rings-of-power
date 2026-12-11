import { createServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { isSupportedOpenCodeVersion, nativeValidation } from "../src/plugin.js";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";

const execute = promisify(execFile);
const pluginPackage = resolve(process.env.RINGS_TEST_PACKAGE || ".");

let modelRequests = 0;
const observedRequests: Array<{ method: string | undefined; url: string | undefined }> = [];
const counterServer = createServer((req, res) => {
  modelRequests++;
  observedRequests.push({ method: req.method, url: req.url });
  req.resume();
  req.on("end", () => {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Unexpected model request during no-model smoke test" } }));
  });
});

await new Promise<void>((done, reject) => {
  counterServer.once("error", reject);
  counterServer.listen(0, "127.0.0.1", () => done());
});

const address = counterServer.address();
assert.ok(address && typeof address === "object", "Expected TCP address for local request counter");
const counterUrl = `http://127.0.0.1:${address.port}/v1`;

const root = await mkdtemp(join(await realpath(tmpdir()), "opencode-rings-shared-smoke-"));
const directory = join(root, "project");
const homeDir = join(root, "home");
const configHome = join(root, "config");
const configDir = join(configHome, "opencode");
const dataHome = join(root, "data");
const stateHome = join(root, "state");
const cacheHome = join(root, "cache");
const loadedStorePath = join(root, "plugin-cold.sqlite");
const seededRoot = "ses_fixture_cold_store";
const storeProbePackage = join(root, "native-store-probe");
const storeProbePath = join(storeProbePackage, "index.mjs");

await Promise.all([
  mkdir(directory, { recursive: true }),
  mkdir(homeDir, { recursive: true }),
  mkdir(configDir, { recursive: true }),
  mkdir(dataHome, { recursive: true }),
  mkdir(stateHome, { recursive: true }),
  mkdir(cacheHome, { recursive: true }),
  mkdir(storeProbePackage, { recursive: true }),
]);

const seed = new Store(loadedStorePath);
try {
  new Engine(seed).start(seededRoot, directory, {
    source: "isolated-test-original-human", text: "Read the seeded cold-store fixture without inference",
    interpretation: "Isolated storage check", constraints: "No native dispatch or model request", acceptance: "Exact record readable",
  }, "seed");
} finally { seed.close(); }

// A test-only plugin runs the INSTALLED store/engine under the actual service
// runtime. It touches only this private fixture root, never a live store. Do
// not substitute a version label on the Node SDK for the real Bun process.
await writeFile(join(storeProbePackage, "package.json"), JSON.stringify({ name: "rings-native-store-probe", type: "module", exports: "./index.mjs" }));
await writeFile(storeProbePath, `
import assert from "node:assert/strict";
import { openSync, closeSync, ftruncateSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Plugin } from "@opencode/plugin/effect";
import { Effect } from "effect";
import { Store, preflightExistingStore, storeLimits, StoreResourceError, StorageBudget, StorageBlockedError } from ${JSON.stringify(pathToFileURL(join(pluginPackage, "dist/src/store.js")).href)};
import { Engine } from ${JSON.stringify(pathToFileURL(join(pluginPackage, "dist/src/engine.js")).href)};
export default Plugin.define({ id: "isolated-native-store-probe", effect: ctx => ctx.command.transform(editor => editor.add({
  name: "rings-fixture-store-check", description: "Test-only private fixture checks; no inference",
  execute: ({ sessionID }) => Effect.gen(function* () {
    const memory = new Store(":memory:");
    try {
      const engine = new Engine(memory);
      const first = engine.start("ses_probe_root", ${JSON.stringify(directory)}, { source: "fixture-source", text: "Memory fixture", interpretation: "Check", constraints: "No native work", acceptance: "Exact replay" }, "start");
      assert.equal(memory.get(first.id).sequence, 1);
      assert.deepEqual([...memory.iterateEvents(first.id)].map(e => e.seq), [1]);
      engine.stop(first.id, "stop");
      memory.change(first.id, "fixture-native-idle", w => { w.cancellations.ses_probe_root = "confirmed"; return w; });
      engine.resume(first.id, "fixture-human-resume");
      assert.deepEqual(memory.replay(first.id), memory.get(first.id));
      assert.throws(() => [...memory.iterateEvents(first.id, { maxBytes: 1 })], StoreResourceError);
    } finally { memory.close(); }
    const coldPath = ${JSON.stringify(join(root, "probe-cold.sqlite"))};
    const cold = new Store(coldPath); cold.close();
    const cannotOpen = Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 14 });
    const guard = preflightExistingStore(coldPath, (file, options) => {
      if (file === coldPath) throw cannotOpen;
      return new DatabaseSync(file, options);
    });
    assert.equal(typeof guard, "function"); guard();
    const largePath = ${JSON.stringify(join(root, "probe-large.sqlite"))};
     const fd = openSync(largePath, "wx", 0o600);
    try { ftruncateSync(fd, storeLimits.copyBytes + 4096); } finally { closeSync(fd); }
     assert.throws(() => preflightExistingStore(largePath, () => { throw cannotOpen; }), StoreResourceError);
     const budgetRoot = ${JSON.stringify(join(root, "budget-probe"))}; mkdirSync(budgetRoot);
     const budgetPath = budgetRoot + "/council.sqlite"; let available = 100 * 1024 ** 2;
     const nativeCeiling = 2 * 1024 ** 2;
     const budget = new StorageBudget(budgetPath, { root: budgetRoot, storeBytes: nativeCeiling, totalBytes: 8 * 1024 ** 2, freeBytes: 1024 ** 2, overheadBytes: 65536, available: () => available });
     const guarded = new Store(budgetPath, undefined, { budget });
     let cappedTransactions = 0;
     try {
       const engine = new Engine(guarded);
       const first = engine.start("ses_budget_root", ${JSON.stringify(directory)}, { source: "fixture", text: "Bounded", interpretation: "Check", constraints: "No I/O", acceptance: "Budget" }, "start");
       const before = guarded.get(first.id);
       available = 0;
       assert.throws(() => guarded.change(first.id, "low-space-denied", w => w), StorageBlockedError);
       assert.deepEqual(guarded.get(first.id), before); assert.equal(guarded.hasOperation(first.id, "low-space-denied"), false);
       available = 100 * 1024 ** 2;
       assert.throws(() => guarded.clearResources(), /Stop active workflows/);
       guarded.recoverResourceStop(() => engine.stop(first.id, "explicit-stop"));
       guarded.clearResources(); assert.equal(guarded.get(first.id).state, "stopped");
       for (let n = 0; n < 30; n++) {
         try { guarded.change(first.id, "grow:" + n, w => { w.humanInputs["source-" + n] = { text: "x".repeat(64000), state: "conversation" }; return w; }); cappedTransactions++; }
         catch (error) { assert.ok(error instanceof StorageBlockedError || /full/i.test(String(error))); break; }
         assert.ok(guarded.resources().storeBytes <= nativeCeiling);
       }
       assert.ok(cappedTransactions > 0 && cappedTransactions < 30, "Expected successful native commits followed by resource rejection: " + JSON.stringify({ cappedTransactions, storage: guarded.resources() }));
       assert.ok(guarded.resources().blocked);
       assert.ok(guarded.resources().physicalStoreBytes <= nativeCeiling);
       assert.equal(guarded.db.prepare("PRAGMA cache_spill").get().cache_spill, 0);
     } finally { guarded.close(); }
    yield* ctx.session.synthetic({ sessionID, text: "NATIVE_STORE_PROBE " + JSON.stringify({
      passed: true, bun: process.versions.bun ?? null, node: process.versions.node,
      installedPackage: ${JSON.stringify(pluginPackage)}, boundedGet: true, iterationReplayResume: true,
       privateCopyAndGuard: true, oversizedFallbackRejected: true,
       resourceBudget: { passed: true, ceilingBytes: nativeCeiling, cappedTransactions, actualBunSQLite: true }
    }), resume: false });
  }).pipe(Effect.asVoid, Effect.orDie)
})) });
`);
await execute(process.execPath, ["--check", storeProbePath], { timeout: 10000 });

const baselineKeys = ["PATH", "TMPDIR", "TERM", "LANG", "LC_ALL", "USER", "SHELL", "SYSTEMROOT", "COMSPEC"] as const;
const env: NodeJS.ProcessEnv = {
  HOME: homeDir,
  OPENCODE_TEST_HOME: homeDir,
  XDG_CONFIG_HOME: configHome,
  XDG_DATA_HOME: dataHome,
  XDG_STATE_HOME: stateHome,
  XDG_CACHE_HOME: cacheHome,
  OPENCODE_CONFIG_DIR: configDir,
};
for (const key of baselineKeys) {
  const value = process.env[key];
  if (value !== undefined) env[key] = value;
}

const isolatedConfig = JSON.stringify({
  $schema: "https://opencode.ai/config.json",
  plugins: [{ package: pluginPackage, options: { statePath: loadedStorePath } }, storeProbePackage],
  update: "disable",
  websearch: false,
  snapshots: false,
  warming: false,
  model: "counter/counter",
  policies: [
    { action: "provider.use", resource: "*", effect: "deny" },
    { action: "provider.use", resource: "counter", effect: "allow" },
  ],
  providers: {
    counter: {
      package: "@opencode/ai/providers/openai-compatible/responses",
      settings: {
        baseURL: counterUrl,
        apiKey: "local-counter",
        transport: "http",
      },
      models: {
        counter: { capabilities: { tools: true } },
      },
    },
  },
});

await Promise.all([
  writeFile(join(configDir, "opencode.json"), isolatedConfig),
  writeFile(join(directory, "opencode.json"), isolatedConfig),
]);
await execute("git", ["init", "--quiet", directory], { env });

let serviceUrl = "";

async function reserveFreePort(): Promise<number> {
  const probe = createTcpServer();
  await new Promise<void>((done, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => done());
  });
  const portAddress = probe.address();
  assert.ok(portAddress && typeof portAddress === "object", "Expected TCP address for service port");
  const port = portAddress.port;
  await new Promise<void>((done) => probe.close(() => done()));
  return port;
}

async function api(method: string, path: string, data?: unknown): Promise<any> {
  const args = ["api", method, path];
  if (data !== undefined) args.push("--data", JSON.stringify(data));
  const result = await execute("opencode", args, { cwd: directory, env, timeout: 20000 });
  return result.stdout.trim() ? JSON.parse(result.stdout) : undefined;
}

let detectedVersion: string | undefined;
let passed = false;
function findDoctor(value: unknown): boolean {
  if (typeof value === "string") {
    if (!value.includes("## Rings Doctor:") || !value.includes("Release: 1.0.0") || !value.includes("Schema: 1 (current only)")) return false;
    const match = /OpenCode: ([^\s]+)/.exec(value);
    if (!match || !isSupportedOpenCodeVersion(match[1]!)) return false;
    detectedVersion = match[1];
    return true;
  }
  if (Array.isArray(value)) return value.some(findDoctor);
  if (value && typeof value === "object") return Object.values(value).some(findDoctor);
  return false;
}

try {
  const servicePort = await reserveFreePort();
  await execute("opencode", ["service", "set", "port", String(servicePort)], { cwd: directory, env, timeout: 10000 });
  await execute("opencode", ["service", "start"], { cwd: directory, env, timeout: 30000 });
  const statusResult = await execute("opencode", ["service", "status"], { cwd: directory, env, timeout: 10000 });
  serviceUrl = statusResult.stdout.trim();
  assert.equal(
    serviceUrl,
    `http://127.0.0.1:${servicePort}`,
    `Expected isolated service on port ${servicePort}, got: ${JSON.stringify(serviceUrl)}`,
  );

  const query = `location%5Bdirectory%5D=${encodeURIComponent(directory)}`;
  let status: any;
  for (let attempt = 0; attempt < 50; attempt++) {
    const plugins = await api("get", `/api/plugin?${query}`);
    status = plugins.data.find((p: { id?: string }) => p.id === "rings-of-power");
    if (status?.state.status === "active") break;
    if (status?.state.status === "failed") throw new Error(JSON.stringify(status));
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.equal(status?.state.status, "active", "Plugin did not become active");
  let probeStatus: any;
  for (let attempt = 0; attempt < 50; attempt++) {
    const plugins = await api("get", `/api/plugin?${query}`);
    probeStatus = plugins.data.find((p: { id?: string }) => p.id === "isolated-native-store-probe");
    if (probeStatus?.state.status === "active") break;
    const failed = plugins.data.filter((p: { state?: { status?: string } }) => p.state?.status === "failed");
    assert.equal(failed.length, 0, JSON.stringify(failed));
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.equal(probeStatus?.state.status, "active", "Test-only native store probe did not load");

  const info = await api("get", "/api/info");
  const cliVersion = (await execute("opencode", ["--version"], { cwd: directory, env, timeout: 10000 })).stdout.trim();
  assert.ok(isSupportedOpenCodeVersion(info.version), "Unsupported native server version");
  assert.equal(cliVersion.replace(/^(?:opencode\s+)?v?/, ""), info.version, "CLI/server version mismatch");

  const providersResponse = await api("get", `/api/provider?${query}`);
  const providerList = (Array.isArray(providersResponse?.data) ? providersResponse.data : []) as Array<{ id: string }>;
  const providers = providerList.map((p) => p.id);
  assert.deepEqual(providers, ["counter"], `Expected only counter provider, got: ${JSON.stringify(providersResponse)}`);

  const { data: session } = await api("post", "/api/session", {
    title: "Rings no-model smoke",
    agent: "ash-nazg",
    model: { providerID: "counter", id: "counter" },
    location: { directory },
  });
  await api("post", `/api/session/${session.id}/command`, { name: "rings-doctor", text: "" });
  await api("post", `/api/experimental/session/${session.id}/wait`);

  const activeResponse = await api("get", "/api/session/active");
  const activeSessions = activeResponse?.data;
  assert.ok(
    activeSessions !== null && typeof activeSessions === "object" && !Array.isArray(activeSessions),
    `Expected /api/session/active data object, got: ${JSON.stringify(activeResponse)}`,
  );
  assert.equal(
    Object.hasOwn(activeSessions, session.id),
    false,
    `Expected session ${session.id} to be settled, got active: ${JSON.stringify(activeResponse)}`,
  );

  const inbox = await api("get", `/api/session/${session.id}/inbox`);
  assert.ok(findDoctor(inbox), "Doctor notice not found in native inbox");
  const doctorText = JSON.stringify(inbox);
  const expectedValidation = nativeValidation(info.version);
  assert.ok(doctorText.includes(expectedValidation.note), `Expected doctor notice to include: ${expectedValidation.note}`);
  assert.ok(!doctorText.includes(`${info.version} is untested`), "Doctor must not contradict recorded local runtime evidence");
  const council = await api("post", `/api/rpc/rings-of-power/council?${query}`, { input: { sessionID: seededRoot } });
  assert.ok(council.output.text.includes("Read the seeded cold-store fixture without inference"), "Installed package could not read its seeded cold store");
  await api("post", `/api/session/${session.id}/command`, { name: "rings-fixture-store-check", text: "" });
  const probeInbox = await api("get", `/api/session/${session.id}/inbox`);
  const notices = probeInbox.data as Array<{ type: string; payload?: { text?: string } }>;
  const notice = notices.find(item => item.type === "synthetic" && item.payload?.text?.startsWith("NATIVE_STORE_PROBE "));
  assert.ok(notice?.payload?.text, "Native store probe notice missing");
  const nativeStore = JSON.parse(notice.payload.text.slice("NATIVE_STORE_PROBE ".length));
  assert.equal(nativeStore.passed, true);
  assert.ok(nativeStore.bun, "This gate requires the actual Bun service runtime");
  // Exercise the actual service's native inbox reducer too, not only Store
  // methods in the probe. This seeds only our new private fixture workflow.
  const lifecycleStore = new Store(loadedStorePath);
  let nativeStatus: { passed: boolean; boundary: number; generation: number; source: string } | undefined;
  try {
    const seeded = new Engine(lifecycleStore).start(session.id, directory, {
      source: "isolated-native-lifecycle-fixture", text: "Exercise native status receipts without inference",
      interpretation: "Private test workflow", constraints: "No child creation or model request", acceptance: "Exact queued/cancelled original-source receipts",
    }, "native-status-seed");
    await api("post", `/api/session/${session.id}/command`, { name: "rings-stop", text: "" });
    const input = await api("post", `/api/session/${session.id}/prompt`, {
      text: "Private fixture status only. Do not resume work.", delivery: "queue", resume: false,
    });
    const source = input.data.id as string;
    assert.ok(source.startsWith("msg_"));
    const waitReceipt = async (delivery: "queued" | "cancelled") => {
      const deadline = Date.now() + 5000;
      for (;;) {
        const w = lifecycleStore.get(seeded.id)!; const receipt = w.humanInputs[source]?.native;
        if (receipt?.delivery === delivery && receipt.generation === w.generation) return w;
        assert.ok(Date.now() < deadline, `Native ${delivery} receipt did not reach the private store`);
        await new Promise(done => setTimeout(done, 20));
      }
    };
    const queued = await waitReceipt("queued");
    assert.equal(queued.state, "stopped"); assert.equal(queued.humanExecution, true);
    assert.ok(queued.rootStatus!.boundary!.sequence! < queued.humanInputs[source]!.native!.enqueuedSequence);
    await api("delete", `/api/session/${session.id}/inbox/${source}`);
    const cancelled = await waitReceipt("cancelled");
    assert.equal(cancelled.humanExecution, false);
    assert.equal(cancelled.humanInputs[source]!.state, "pending", "native cancellation is not human classification");
    assert.equal(Object.keys(cancelled.dispatches).length, 1, "no child admission or replay");
    nativeStatus = { passed: true, boundary: cancelled.rootStatus!.boundary!.sequence!, generation: cancelled.generation, source };
  } finally { lifecycleStore.close(); }

  assert.equal(
    modelRequests,
    0,
    `Expected 0 model requests during /rings-doctor, observed ${modelRequests}: ${JSON.stringify(observedRequests)}`,
  );

  console.log(JSON.stringify({
    passed: true,
    directory,
    session: session.id,
    plugin: status.state.status,
    opencode: detectedVersion,
    serverVersion: info.version,
    serverPID: info.pid,
    cliVersion: info.version,
    pluginPackage,
    providers,
    modelRequests,
    isolatedService: true,
    nativeStore,
    nativeStatus,
    scopedDoctorValidation: true,
    serviceUrl,
    counterUrl,
  }, null, 2));
  passed = true;
} finally {
  await execute("opencode", ["service", "stop"], { cwd: directory, env, timeout: 15000 }).catch(() => {});
  await new Promise<void>((done) => counterServer.close(() => done()));
  if (passed) await rm(root, { recursive: true, force: true }).catch(() => {});
  else console.error(JSON.stringify({ isolatedFailureRoot: root, note: "Private failed fixture retained outside repositories; inspect before another test attempt." }));
}
