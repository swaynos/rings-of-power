import { mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { isSupportedOpenCodeVersion } from "../src/plugin.js";

const execute = promisify(execFile);
const directory = await mkdtemp(join(await realpath(tmpdir()), "opencode-rings-shared-smoke-"));
await execute("git", ["init", "--quiet", directory]);
await writeFile(join(directory, "opencode.json"), JSON.stringify({
  $schema: "https://opencode.ai/config.json",
  plugins: [resolve(".")],
}));
async function api(method: string, path: string, data?: unknown): Promise<any> {
  const args = ["api", method, path];
  if (data !== undefined) args.push("--data", JSON.stringify(data));
  const result = await execute("opencode", args, { cwd: directory, timeout: 20000 });
  return result.stdout.trim() ? JSON.parse(result.stdout) : undefined;
}
const query = `location%5Bdirectory%5D=${encodeURIComponent(directory)}`;
let status: any;
for (let attempt = 0; attempt < 20; attempt++) {
  const plugins = await api("get", `/api/plugin?${query}`);
  status = plugins.data.find((p: { id?: string }) => p.id === "rings-of-power");
  if (status?.state.status === "active") break;
  if (status?.state.status === "failed") throw new Error(JSON.stringify(status));
  await new Promise((done) => setTimeout(done, 100));
}
assert.equal(status?.state.status, "active", "Plugin did not become active");
const { data: session } = await api("post", "/api/session", { title: "Rings no-model smoke", location: { directory } });
await api("post", `/api/session/${session.id}/command`, { name: "rings-doctor", text: "" });
const inbox = await api("get", `/api/session/${session.id}/inbox`);
let detectedVersion: string | undefined;
function findDoctor(value: unknown): boolean {
  if (typeof value === "string") {
    try {
      const data = JSON.parse(value);
      if (data.plugin === "0.1.0" && typeof data.opencode === "string" && isSupportedOpenCodeVersion(data.opencode) && data.workflow === "open-ended") {
        detectedVersion = data.opencode;
        return true;
      }
      return false;
    } catch { return false; }
  }
  if (Array.isArray(value)) return value.some(findDoctor);
  if (value && typeof value === "object") return Object.values(value).some(findDoctor);
  return false;
}
assert.ok(findDoctor(inbox), "Doctor notice not found in native inbox");
console.log(JSON.stringify({
  passed: true, directory, session: session.id, plugin: status.state.status,
  opencode: detectedVersion, modelRequests: 0, serverRestarted: false,
}, null, 2));
