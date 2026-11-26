import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Effect, type Scope } from "effect";
import { OpenCode } from "@opencode/sdk/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";

const execute = promisify(execFile);
test("installed package loads through the native OpenCode plugin loader", { timeout: 110000 }, async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "opencode-rings-package-"));
  const packed = await execute("npm", ["pack", "--json", "--pack-destination", root], { cwd: process.cwd(), timeout: 30000 });
  const info = JSON.parse(packed.stdout)[0];
  const expected = [
    ...["plugin", "contracts", "runtime", "compatibility", "coordination", "assignments"]
      .flatMap((name) => [".js", ".d.ts", ".js.map"].map((ext) => `dist/src/${name}${ext}`)),
    "examples/opencode.jsonc", "examples/coordination.jsonc", "package.json", "README.md",
    ...[["invoice", "invoice"], ["exports", "export"], ["sync", "sync"]]
      .flatMap(([directory, module]) => ["PROJECT.md", `${module}.mjs`, `${module}.test.mjs`]
        .map((file) => `examples/scenarios/${directory}/${file}`)),
    ...["README.md", "operator-guide.md", "implementation-status.md", "dependency-review.md",
      "writing-guide.md", "work-hierarchy.md", "wizards-and-disputes.md", "coordination.md", "tooling.md",
      "limitations.md", "scenarios.md"].map((path) => `docs/${path}`),
  ];
  assert.deepEqual(info.files.map((file: { path: string }) => file.path).sort(), expected.sort(),
    "The package must contain only the current runtime, example, and documentation");
  const prefix = join(root, "installed");
  await execute("npm", ["install", "--prefix", prefix, "--ignore-scripts", "--no-audit", "--no-fund", join(root, info.filename)], { timeout: 60000 });
  const directory = join(root, "project");
  const config = join(root, "config");
  await mkdir(directory); await mkdir(config);
  const installed = join(prefix, "node_modules", "rings-of-power");
  assert.deepEqual(JSON.parse(await readFile(join(installed, "package.json"), "utf8")).exports,
    { ".": "./dist/src/plugin.js" });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* OpenCode.create<never>({
      app: { version: "2.4.1" }, database: { path: join(root, "opencode.db") },
      config: { directory: config, project: false, claude: false, content: JSON.stringify({ plugins: [installed] }) },
      models: { fetch: false, snapshot: false }, fs: { filewatcher: false, fff: false },
    });
    yield* host.session.create({ location: Location.Ref.make({ directory: AbsolutePath.make(directory) }) });
    let loaded = false;
    let observed: unknown;
    for (let attempt = 0; attempt < 100; attempt++) {
      const plugins = yield* host.plugin.list({ location: { directory } });
      observed = plugins.data;
      const plugin = plugins.data.find((p: { id?: string }) => p.id === "rings-of-power");
      if (plugin?.state.status === "active") { loaded = true; break; }
      if (plugin?.state.status === "failed") break;
      yield* Effect.sleep("100 millis");
    }
    assert.equal(loaded, true, JSON.stringify(observed));
    const commands = yield* host.command.list({ location: { directory } });
    assert.ok(commands.data.some((c: { name: string }) => c.name === "rings-doctor"));
    assert.ok(!commands.data.some((c: { name: string }) => c.name === "rings-start"));
  })));
});
