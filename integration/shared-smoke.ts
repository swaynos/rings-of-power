import { createServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { isSupportedOpenCodeVersion } from "../src/plugin.js";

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

await Promise.all([
  mkdir(directory, { recursive: true }),
  mkdir(homeDir, { recursive: true }),
  mkdir(configDir, { recursive: true }),
  mkdir(dataHome, { recursive: true }),
  mkdir(stateHome, { recursive: true }),
  mkdir(cacheHome, { recursive: true }),
]);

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
  plugins: [pluginPackage],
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
    serviceUrl,
    counterUrl,
  }, null, 2));
} finally {
  await execute("opencode", ["service", "stop"], { cwd: directory, env, timeout: 15000 }).catch(() => {});
  await new Promise<void>((done) => counterServer.close(() => done()));
  await rm(root, { recursive: true, force: true }).catch(() => {});
}
