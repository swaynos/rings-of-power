import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { Cause, Deferred, Effect, Stream, type Scope } from "effect";
import { OpenCode, type OpenCodeEvent } from "@opencode/sdk/effect";
import { Agent, Model, Plugin, Provider } from "@opencode/plugin/effect";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import type { Session } from "@opencode/schema/session";
import type { SessionMessage } from "@opencode/schema/session-message";
import { Store } from "../src/store.js";
import { SCHEMA } from "../src/schema.js";
import { fixtureResponse, fixtureTurnResponse } from "./responses.js";

const execute = promisify(execFile);
const sdkVersion: string = JSON.parse(await readFile(join(process.cwd(), "node_modules/@opencode/sdk/package.json"), "utf8")).version;
test("installed package loads and classifies a real native permission rejection across dependency graphs", { timeout: 110000 }, async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "opencode-rings-package-"));
  const packed = await execute("npm", ["pack", "--json", "--pack-destination", root], { cwd: process.cwd(), timeout: 30000 });
  const packedJSON = JSON.parse(packed.stdout);
  const info = Array.isArray(packedJSON) ? packedJSON[0] : packedJSON["rings-of-power"];
  assert.ok(info?.filename, "npm pack must return an identifiable archive (npm 11 array or npm 12 package map)");
  const tarballSHA256 = createHash("sha256").update(await readFile(join(root, info.filename))).digest("hex");
  const expected = [
    ...(await readdir("src", { recursive: true })).filter(name => name.endsWith(".ts") && !name.endsWith(".d.ts")).flatMap(name => [".js", ".d.ts", ".js.map"].map(ext => `dist/src/${name.slice(0, -3)}${ext}`)),
    "examples/opencode.jsonc", "examples/coordination.jsonc", "package.json", "README.md",
    "scripts/deployment.mjs", "scripts/environment.mjs", "scripts/release.mjs",
    ...[["invoice", "invoice"], ["exports", "export"], ["outbox", "outbox"]]
      .flatMap(([directory, module]) => ["PROJECT.md", `${module}.mjs`, `${module}.test.mjs`]
        .map((file) => `examples/scenarios/${directory}/${file}`)),
    ...["README.md", "operator-guide.md", "implementation-status.md", "dependency-review.md",
      "writing-guide.md", "work-hierarchy.md", "wizards-and-disputes.md", "coordination.md", "tooling.md",
       "limitations.md", "scenarios.md", "storage-recovery.md", "autonomous-council.md", "goal-recovery.md", "upgrades.md"].map((path) => `docs/${path}`),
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
    { ".": "./dist/src/plugin.js", "./tui": "./dist/src/tui.js", "./rpc": "./dist/src/rpc.js",
      "./commands": "./dist/src/command-outcome.js", "./command-view": "./dist/src/command-view.js" });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* OpenCode.create<never>({
      app: { version: sdkVersion }, database: { path: join(root, "opencode.db") },
      config: { directory: config, project: false, claude: false, content: JSON.stringify({ plugins: [{ package: installed, options: { statePath: join(root, "loader-council.sqlite") } }] }) },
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

  // Resolve from the actual installed plugin and SDK entrypoints, not just
  // repository node_modules. Matching versions must NOT mask separate classes.
  const pkg = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as {
    peerDependencies: Record<string, string>;
  };
  const dependencies = [
    ["@opencode/core", pkg.peerDependencies["@opencode/core"]!, sdkVersion, "@opencode/core/permission"],
    ["@opencode/plugin", pkg.peerDependencies["@opencode/plugin"]!, sdkVersion, "@opencode/plugin/effect"],
    ["@opencode/schema", pkg.peerDependencies["@opencode/schema"]!, sdkVersion, "@opencode/schema/session"],
    ["effect", pkg.peerDependencies.effect!, pkg.peerDependencies.effect!, "effect"],
  ] as const;
  // These packages expose import-only exports. Use Node's real ESM resolver
  // with explicit parent URLs (the flag enables its second argument), not CJS
  // require.resolve or a guessed node_modules path. No helper file is written.
  const resolved = await execute(process.execPath, ["--experimental-import-meta-resolve", "--input-type=module", "--eval",
    `const [plugin, sdk, entries] = JSON.parse(process.argv[1]); console.log(JSON.stringify(entries.map(entry => ({ own: import.meta.resolve(entry, plugin), host: import.meta.resolve(entry, sdk) }))));`,
    JSON.stringify([pathToFileURL(join(installed, "dist/src/plugin.js")).href, import.meta.resolve("@opencode/sdk/effect"), dependencies.map(([, , , entry]) => entry)]),
  ], { timeout: 5000 });
  const entries = JSON.parse(resolved.stdout) as Array<{ own: string; host: string }>;
  const graphs = [];
  for (const [index, [name, ownVersion, hostVersion]] of dependencies.entries()) {
    const ownRoot = await realpath(join(prefix, "node_modules", name));
    const hostRoot = await realpath(join(process.cwd(), "node_modules", name));
    const ownEntry = await realpath(fileURLToPath(entries[index]!.own));
    const hostEntry = await realpath(fileURLToPath(entries[index]!.host));
    const ownManifest = JSON.parse(await readFile(join(ownRoot, "package.json"), "utf8"));
    const hostManifest = JSON.parse(await readFile(join(hostRoot, "package.json"), "utf8"));
    assert.equal(ownManifest.name, name); assert.equal(ownManifest.version, ownVersion);
    assert.equal(hostManifest.name, name); assert.equal(hostManifest.version, hostVersion);
    assert.ok(ownEntry.startsWith(ownRoot + "/"), `${name} must resolve in the installed dependency graph`);
    assert.ok(hostEntry.startsWith(hostRoot + "/"), `${name} must resolve in the SDK host root graph`);
    assert.notEqual(ownEntry, hostEntry, `${name} must exercise a different copy from the SDK host`);
    graphs.push({ name, ownVersion, hostVersion, ownEntry, hostEntry });
  }
  const installedPermission = await import(entries[0]!.own) as typeof import("@opencode/core/permission");
  const hostPermission = await import(entries[0]!.host) as typeof import("@opencode/core/permission");
  assert.notEqual(installedPermission.DeclinedError, hostPermission.DeclinedError,
    "The installed plugin must really encounter a permission error from another class copy");

  console.log(JSON.stringify({ contract: "installed-dependency-graphs", installed, tarballSHA256, graphs, classCopiesDistinct: true }));
  const nativeDirectory = join(root, "native-project");
  const nativeConfig = join(root, "native-config");
  const statePath = join(root, "installed-council.sqlite");
  await mkdir(nativeDirectory); await mkdir(nativeConfig);
  const roles = ["rings-game-master", "rings-worker", "rings-owner", "rings-nenya", "rings-vilya", "rings-narya", "rings-wizard"];
  const ready = Deferred.makeUnsafe<void>(); const rejected = Deferred.makeUnsafe<void>();
  const requests: string[] = [];
  const asked: Array<{ sessionID: string; action: string; resources: readonly string[]; decision: "reject" }> = [];
  let nativeFailure: unknown; let started = false; let controlSent = false;
  let phase: "control" | "start" = "control";
  const originalMetadata = { installedAdmission: { original: "preserve-root-metadata" } };
  const objective = "Exercise the installed Rings native permission rejection without external inference.";
  const native = await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<{ rootID: string; metadata: unknown; toolNames: string[] }, unknown, Scope.Scope> {
    const host = yield* OpenCode.create<never>({
      app: { version: sdkVersion }, database: { path: join(root, "native-opencode.db") },
      config: { directory: nativeConfig, project: false, claude: false, content: JSON.stringify({
        experimental: { subagent_depth: 3 },
        plugins: [{ package: installed, options: { statePath } }],
        providers: { fixture: {
          package: "@opencode/ai/providers/openai-compatible/responses",
          settings: { baseURL: "http://fixture.invalid/v1", apiKey: "local-fixture", transport: "http" },
          models: Object.fromEntries(["ash-nazg", ...roles].map(id => [id, { capabilities: { tools: true } }])),
        } },
        agents: {
          "ash-nazg": { mode: "primary", model: "fixture/ash-nazg", permissions: [{ action: "*", resource: "*", effect: "allow" }] },
          ...Object.fromEntries(roles.map(id => [id, { mode: "subagent", model: `fixture/${id}`, permissions: [] }])),
        },
      }) },
      models: { fetch: false, snapshot: false }, fs: { filewatcher: false, fff: false },
      // Observe the unmodified native executor's failure; do not fake a tool,
      // permission decision, Rings context, or dispatch result.
      plugins: [Plugin.define({ id: "installed-admission-observer", effect: ctx => Effect.gen(function* () {
        yield* ctx.session.hook("title", event => Effect.sync(() => { event.result = "Installed admission fixture"; }));
        yield* ctx.tool.transform(editor => editor.update("subagent", tool => {
          const execute = tool.execute;
          tool.execute = (input, context) => execute(input, context).pipe(Effect.tapCause(cause => Effect.sync(() => { nativeFailure = Cause.squash(cause); })));
        }));
      }) })],
      fetch: async (url: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(url, init);
        assert.equal(new URL(request.url).origin, "http://fixture.invalid", "all inference must stay inside the scripted local fetch fixture");
        const body = await request.json() as { model: string };
        requests.push(body.model);
        if (phase === "control") {
          if (controlSent) return fixtureTurnResponse(requests.length);
          controlSent = true;
          return fixtureResponse(requests.length, { type: "function_call", id: "fc_control", call_id: "call_control", name: "rings_control", arguments: JSON.stringify({ action: "status" }) }, true);
        }
        if (body.model === "ash-nazg" && !started) {
          started = true;
          // The shared response helper emits native execute/codeMode, which
          // invokes the INSTALLED plugin's tools.rings.start in real context.
          return fixtureTurnResponse(requests.length, { calls: [{ name: "rings_start", arguments: {
            interpretation: "Installed admission class-copy check", constraints: "No child may start after rejection", acceptance: "Durable failed dispatch, not uncertain",
          } }] });
        }
        return fixtureTurnResponse(requests.length);
      },
    });
    yield* host.event.subscribe().pipe(Stream.runForEach((event: OpenCodeEvent) => Effect.gen(function* () {
      if (event.type === "server.connected") { yield* Deferred.succeed(ready, undefined); return; }
      if (event.type !== "permission.asked") return;
      asked.push({ sessionID: event.data.sessionID, action: event.data.action, resources: event.data.resources, decision: "reject" });
      yield* host.permission.reply({ sessionID: event.data.sessionID, requestID: event.data.id, decision: "reject" });
      yield* Deferred.succeed(rejected, undefined);
    })), Effect.forkScoped);
    yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"));
    const session = yield* host.session.create({
      agent: Agent.ID.make("ash-nazg"), model: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("ash-nazg") },
      metadata: originalMetadata, location: Location.Ref.make({ directory: AbsolutePath.make(nativeDirectory) }),
    });
    // Explicit root SESSION cap: role profiles are deliberately local, not an
    // inherited ancestor cap. A broad parent profile must not hide this ASK.
    yield* host.session.update({ sessionID: session.id, permissions: [{ action: "subagent", resource: "rings-game-master", effect: "ask" }] });
    yield* host.session.prompt({ sessionID: session.id, text: "Read direct native Rings status before any workflow exists." });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("10 seconds"));
    const controlMessages = (yield* host.session.context({ sessionID: session.id })) as SessionMessage.Info[];
    const control = controlMessages.flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "tool" && p.name === "rings_control") : [])[0];
    assert.ok(control?.type === "tool" && control.state.status === "error", "direct installed control must reach its domain refusal");
    assert.match(control.state.error.message, /No current-schema workflow/);
    assert.doesNotMatch(control.state.error.message, /Symbol/);
    assert.deepEqual(asked, [], "read-only control must not request a GM");
    const beforeStartRequests = requests.length;
    phase = "start";
    yield* host.session.prompt({ sessionID: session.id, text: objective });
    yield* host.session.wait({ sessionID: session.id }).pipe(Effect.timeout("10 seconds"));
    const messages = (yield* host.session.context({ sessionID: session.id })) as SessionMessage.Info[];
    const tools = messages.flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "tool") : []);
    if (asked.length !== 1) {
      const reader = new Store(statePath);
      try {
        console.log(JSON.stringify({ contract: "installed-native-permission-rejection-failure", installed, tarballSHA256, statePath,
          requests, asked, nativeFailure, messages, persistedWorkflows: reader.list(),
          session: yield* host.session.get({ sessionID: session.id }),
          plugins: (yield* host.plugin.list({ location: { directory: nativeDirectory } })).data.filter((p: { id?: string }) => p.id === "rings-of-power") }));
      } finally { reader.close(); }
    }
    assert.equal(asked.length, 1, "Installed rings.start must reach the actual native permission ASK before REJECT; inspect the captured native codeMode result on failure");
    yield* Deferred.await(rejected).pipe(Effect.timeout("1 second"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(nativeDirectory) })).data as Session.Info[];
    assert.deepEqual(sessions.map(s => s.id), [session.id], "REJECT must create no GM or other native child");
    assert.deepEqual(asked, [{ sessionID: session.id, action: "subagent", resources: ["rings-game-master"], decision: "reject" }]);
    assert.ok(started); assert.ok(requests.length >= beforeStartRequests + 2, "root must consume the actual tool failure and finish its turn");
    assert.ok(requests.every(model => model === "ash-nazg"), JSON.stringify(requests));
    assert.ok(nativeFailure instanceof hostPermission.DeclinedError, "actual native executor must return its host permission rejection");
    assert.equal(nativeFailure instanceof installedPermission.DeclinedError, false, "rejection classification must not depend on installed class identity");
    const current = yield* host.session.get({ sessionID: session.id });
    assert.deepEqual(current.permissions, [{ action: "subagent", resource: "rings-game-master", effect: "ask" }]);
    assert.ok(tools.some(p => p.type === "tool" && p.name === "execute"), "Rings start must travel through actual native codeMode");
    return { rootID: session.id, metadata: current.metadata, toolNames: tools.map(p => p.type === "tool" ? p.name : "") };
  })));
  // Reopen only AFTER the SDK/plugin scope has fully closed. These are durable
  // installed-plugin SQLite records, not a repository-local engine execution.
  const store = new Store(statePath);
  try {
    const workflows = store.list(); assert.equal(workflows.length, 1);
    const workflow = workflows[0]!;
    assert.equal(workflow.root, native.rootID);
    assert.equal(workflow.actors.ash?.sessionID, native.rootID);
    assert.equal(workflow.actors.gm?.sessionID, undefined);
    assert.equal(workflow.objectives[0]?.text, objective);
    assert.deepEqual(native.metadata, { ...originalMetadata, rings: { schema: SCHEMA, workflow: workflow.id, root: native.rootID, actor: "ash" } });
    const dispatches = Object.values(workflow.dispatches); assert.equal(dispatches.length, 1);
    const dispatch = dispatches[0]!;
    assert.equal(dispatch.actor, "gm"); assert.equal(dispatch.parent, "ash");
    assert.equal(dispatch.state, "failed", "known native permission rejection must never persist as uncertain across package class copies");
    assert.equal(dispatch.sessionID, undefined); assert.deepEqual(dispatch.observedSessions ?? [], []);
    assert.match(dispatch.error ?? "", /Permission|reject|declin/i);
    assert.equal(store.replay(workflow.id)?.dispatches[dispatch.id]?.state, "failed", "durable event replay must agree with the SQLite projection");
    assert.deepEqual(workflow.background, {}, "native admission must be settled");
    console.log(JSON.stringify({ contract: "installed-native-permission-rejection", installed, tarballSHA256, statePath, graphs,
      classCopiesDistinct: true, nativeFailureTag: (nativeFailure as { _tag: string })._tag,
      rootID: native.rootID, metadata: native.metadata, toolNames: native.toolNames, directControlDomainRefusal: true, asked,
      requests, gmRequests: requests.filter(model => model === "rings-game-master").length,
      gmChildren: 0, dispatch, persistedAfterHostClose: true, externalInferenceRequests: 0 }));
  } finally { store.close(); }
});
