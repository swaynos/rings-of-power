import { mkdtemp, mkdir, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { OpenCode } from "@opencode/sdk/effect";
import { Agent, Model, Provider, type Plugin } from "@opencode/plugin/effect";
import { buildPlugin } from "../src/plugin.js";
import { fixtureResponse } from "./responses.js";

export const fixed = "export const total = (price, discount, tax) => price * (1 - discount) * (1 + tax);\n";
export const broken = "export const total = (price, discount, tax) => price * (1 + tax) - discount;\n";
export const checks = 'import test from "node:test"; import assert from "node:assert/strict"; import { total } from "./invoice.mjs"; test("discount before tax", () => assert.equal(total(100, 0.1, 0.2), 108));\n';
export const task = { task: "Fix total: discount is a fraction and applies before tax. Preserve other files.",
  files: ["invoice.mjs"], checks: ["node --test invoice.test.mjs"] };
export const model = { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") };
export const ownerAgent = Agent.ID.make("rings-one-ring");
export function response(index: number, call?: { name: string; arguments: unknown }) {
  return fixtureResponse(index, call
    ? { id: `fc_${index}`, type: "function_call", call_id: `call_${index}`, name: call.name,
      arguments: JSON.stringify(call.arguments), status: "completed" }
    : { id: `msg_${index}`, type: "message", role: "assistant", status: "completed",
      content: [{ type: "output_text", text: "Complete.", annotations: [] }] }, !!call);
}
export async function fixture(fetch: (body: any, request: Request) => Promise<Response>, options: {
  coordination?: boolean;
  permissions?: Array<{ action: string; resource: string; effect: "allow" | "ask" | "deny" }>;
  plugins?: Plugin.Plugin[];
} = {}) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "opencode-rings-"));
  const directory = join(root, "project");
  const config = join(root, "config");
  await mkdir(directory); await mkdir(config);
  await writeFile(join(directory, "invoice.mjs"), broken);
  await writeFile(join(directory, "invoice.test.mjs"), checks);
  await writeFile(join(directory, "user-notes.txt"), "Keep this user work.\n");
  const plugin = buildPlugin();
  const host = OpenCode.create<never>({
    app: { version: "2.3.0" }, database: { path: join(root, "opencode.db") },
    config: { directory: config, project: false, claude: false, content: JSON.stringify({
      providers: { fixture: {
        package: "@opencode/ai/providers/openai-compatible/responses",
        settings: { baseURL: "http://fixture.invalid/v1", apiKey: "local-fixture", transport: "http" },
        models: { fixture: { capabilities: { tools: true } } },
      } },
      agents: {
        "rings-one-ring": { mode: "primary", model: "fixture/fixture",
          permissions: [{ action: "*", resource: "*", effect: "allow" }, ...options.permissions ?? []] },
        ...Object.fromEntries(["worker", "owner", "reviewer", "wizard"].map((role) =>
          [`rings-${role}`, { mode: "subagent", model: "fixture/fixture",
            permissions: [{ action: "*", resource: "*", effect: "deny" }] }])),
      },
    }) },
    models: { fetch: false, snapshot: false }, fs: { filewatcher: false, fff: false },
    plugins: [{ ...plugin, effect: (ctx: Plugin.Context) => plugin.effect({ ...ctx, options: { coordination: options.coordination } }) },
      ...options.plugins ?? []],
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      assert.equal(new URL(request.url).hostname, "fixture.invalid");
      return fetch(await request.json(), request);
    },
  });
  return { directory, root, config, host };
}
