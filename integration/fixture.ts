import { cp, mkdtemp, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { OpenCode } from "@opencode/sdk/effect";
import { Agent, Model, Provider, Plugin } from "@opencode/plugin/effect";
import { buildPlugin as sourcePlugin, roleAgents } from "../src/plugin.js";
import { pathToFileURL } from "node:url";
import { fixtureTurnResponse, type ToolCall, type TurnOutput } from "./responses.js";
import type { StoragePolicy } from "../src/storage-budget.js";
const buildPlugin: typeof sourcePlugin = process.env.RINGS_TEST_PACKAGE
  ? (await import(pathToFileURL(join(process.env.RINGS_TEST_PACKAGE, "dist/src/plugin.js")).href)).buildPlugin
  : sourcePlugin;

export const fixed = "export const total = (price, discount, tax) => price * (1 - discount) * (1 + tax);\n";
export const broken = "export const total = (price, discount, tax) => price * (1 + tax) - discount;\n";
export const checks = 'import test from "node:test"; import assert from "node:assert/strict"; import { total } from "./invoice.mjs"; test("discount before tax", () => assert.equal(total(100, 0.1, 0.2), 108));\n';
export const model = { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") };
export const roleModel = (agent: string) => ({ providerID: Provider.ID.make("fixture"), id: Model.ID.make(agent) });
export const ownerAgent = Agent.ID.make("ash-nazg");
// Label embedded evidence with the SDK actually executing it, not the old
// deployment's version. Native CLI/service checks remain separate.
export const sdkVersion: string = JSON.parse(await readFile(join(process.cwd(), "node_modules/@opencode/sdk/package.json"), "utf8")).version;

export function response(index: number, output?: ToolCall | TurnOutput) {
  if (output === undefined) return fixtureTurnResponse(index);
  if ("name" in output) return fixtureTurnResponse(index, { calls: [output] });
  return fixtureTurnResponse(index, output);
}

export type ScenarioName = "invoice" | "exports" | "outbox";

export async function fixture(fetch: (body: any, request: Request) => Promise<Response>, options: {
  permissions?: Array<{ action: string; resource: string; effect: "allow" | "ask" | "deny" }>;
  plugins?: Plugin.Plugin[];
  workerPermissions?: Array<{ action: string; resource: string; effect: "allow" | "ask" | "deny" }>;
  inheritModels?: string[];
  subagentDepth?: number;
  scenario?: ScenarioName;
  storageBudget?: StoragePolicy;
} = {}) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "opencode-rings-"));
  const directory = join(root, "project");
  const config = join(root, "config");
  await mkdir(directory); await mkdir(config);
  if (options.scenario) {
    await cp(join(process.cwd(), "examples", "scenarios", options.scenario), directory, { recursive: true });
  } else {
    await writeFile(join(directory, "invoice.mjs"), broken);
    await writeFile(join(directory, "invoice.test.mjs"), checks);
    await writeFile(join(directory, "user-notes.txt"), "Keep this user work.\n");
  }
  await writeFile(join(directory, "user-notes.txt"), "Keep this user work.\n");
  const modelIds = ["fixture", "ash-nazg", "build", "general", ...roleAgents];
  const host = OpenCode.create<never>({
    app: { version: sdkVersion }, database: { path: join(root, "opencode.db") },
    config: { directory: config, project: false, claude: false, content: JSON.stringify({
      experimental: { subagent_depth: options.subagentDepth ?? 3 },
      providers: { fixture: {
        package: "@opencode/ai/providers/openai-compatible/responses",
        settings: { baseURL: "http://fixture.invalid/v1", apiKey: "local-fixture", transport: "http" },
        models: Object.fromEntries(modelIds.map((id) => [id, { capabilities: { tools: true } }])),
      } },
      agents: {
        "ash-nazg": { mode: "primary", model: "fixture/ash-nazg",
          permissions: [{ action: "*", resource: "*", effect: "allow" }, ...options.permissions ?? []] },
        ...Object.fromEntries(roleAgents.map((id) =>
          [id, { mode: "subagent", ...options.inheritModels?.includes(id) ? {} : { model: `fixture/${id}` },
            permissions: id === "rings-worker" ? options.workerPermissions ?? [] : [] }])),
      },
    }) },
    models: { fetch: false, snapshot: false }, fs: { filewatcher: false, fff: false },
    plugins: [
      buildPlugin({ statePath: join(root, "council.sqlite"), storageBudget: options.storageBudget }),
      Plugin.define({ id: "test-no-auxiliary-inference",
        effect: (ctx) => ctx.session.hook("title", (event) => Effect.sync(() => { event.result = "Fixture"; })).pipe(Effect.asVoid) }),
      ...options.plugins ?? [],
    ],
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      assert.equal(new URL(request.url).hostname, "fixture.invalid");
      return fetch(await request.json(), request);
    },
  });
  return { directory, root, config, host };
}
