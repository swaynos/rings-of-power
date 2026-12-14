import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Effect, Schema } from "effect";
import * as Runtime from "@opencode/core/tool/runtime";
import { toolInput } from "../src/tool-schema.js";

// Reuse an existing foreign Effect 4.1.0 tree when available; otherwise create
// an ephemeral copy in os.tmpdir() and remove it after the test run so fresh
// checkouts (including CI) pass without leaking copies into .artifacts/.
const hostEffect = await realpath(dirname(dirname(fileURLToPath(import.meta.resolve("effect")))));
let existingEffect: string | undefined = process.env.RINGS_EFFECT_COPY;
if (!existingEffect) {
  const artifacts = join(process.cwd(), ".artifacts/installed-admission-review");
  try {
    for (const entry of (await readdir(artifacts)).filter(name => name.startsWith("tool-schema-unit-")).reverse()) {
      const candidate = join(artifacts, entry, "node_modules/effect");
      try {
        const physical = await realpath(candidate);
        if (physical !== hostEffect && JSON.parse(await readFile(join(physical, "package.json"), "utf8")).version === "4.1.0") { existingEffect = physical; break; }
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    }
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
}
const root = await mkdtemp(join(await realpath(tmpdir()), "rings-tool-schema-unit-"));
after(async () => { await rm(root, { recursive: true, force: true }); });
const ownEffect = join(root, "node_modules/effect");
await mkdir(join(root, "node_modules"));
if (existingEffect) {
  assert.notEqual(await realpath(existingEffect), hostEffect);
  await symlink(existingEffect, ownEffect, "dir");
} else {
  await mkdir(ownEffect);
  await cp(join(hostEffect, "package.json"), join(ownEffect, "package.json"));
  await cp(join(hostEffect, "dist"), join(ownEffect, "dist"), { recursive: true });
}
await mkdir(join(root, "plugin"));
await cp(new URL("../src/tool-schema.js", import.meta.url), join(root, "plugin/tool-schema.js"));
const own = await import(pathToFileURL(join(ownEffect, "dist/index.js")).href) as typeof import("effect");
const ownAdapter = await import(pathToFileURL(join(root, "plugin/tool-schema.js")).href) as typeof import("../src/tool-schema.js");
assert.notEqual(own.Schema.String, Schema.String);

function inputSchema(S: typeof Schema) {
  const text = S.String.check(S.isPattern(/\S/));
  return S.Struct({
    name: text,
    mode: S.Literals(["status", "start"]),
    detail: S.optionalKey(S.Struct({ path: text, tags: S.Array(S.Literals(["read", "write"])) })),
    items: S.Array(S.Struct({ name: text, enabled: S.Boolean })),
  });
}
const good = { name: "fixture", mode: "start", detail: { path: "local", tags: ["read"] }, items: [{ name: "bounded", enabled: true }] };

// OpenCode 2.4.3 exposes decoding through execute, not a separate decode export.
// This probe executor uses no context services; only the native codemode flag is read.
const decode = (tool: Parameters<typeof Runtime.execute>[0], input: unknown, codemode: boolean) => Effect.gen(function* () {
  let decoded: unknown;
  yield* Runtime.execute({ ...tool, execute: value => { decoded = value; return Effect.succeed({ content: "" }); } }, input, { codemode } as Parameters<typeof Runtime.execute>[2]);
  return decoded;
});

for (const [label, S, wrap] of [["same-copy", Schema, toolInput], ["cross-copy", own.Schema, ownAdapter.toolInput]] as const) {
  const schema = inputSchema(S);
  const adapted = wrap(schema);
  const tool = { name: "probe", description: "Schema boundary fixture", input: adapted, execute: () => Effect.succeed({ content: "unused" }), options: { namespace: "fixture", codemode: true } };
  test(`${label}: native direct/codeMode decode and strict catalogue preserve optional nested arrays/literals`, async () => {
    assert.deepEqual(await Effect.runPromise(decode(tool, good, false)), good);
    assert.deepEqual(await Effect.runPromise(decode(tool, good, true)), good);
    const minimal = { name: "fixture", mode: "status", items: [] };
    assert.deepEqual(await Effect.runPromise(decode(tool, minimal, true)), minimal);
    const expected = Runtime.definition({ ...tool, input: inputSchema(Schema) }, true).inputSchema;
    assert.deepEqual(Runtime.definition(tool, true).inputSchema, expected);
    assert.equal(expected.additionalProperties, false);
    assert.equal(adapted["~standard"].jsonSchema.input({ target: "draft-07" }).additionalProperties, false);
    assert.throws(() => adapted["~standard"].jsonSchema.input({ target: "unsupported" }), /Unsupported/);
  });
  for (const [reason, invalid] of [
    ["required", { mode: "start", items: [] }],
    ["non-whitespace", { ...good, name: "   " }],
    ["literal", { ...good, mode: "unknown" }],
    ["nested array literal", { ...good, detail: { path: "local", tags: ["unknown"] } }],
    ["wrong type", { ...good, items: [{ name: "bounded", enabled: "yes" }] }],
    ["root excess", { ...good, unexpected: true }],
    ["optional nested excess", { ...good, detail: { ...good.detail, unexpected: true } }],
    ["array nested excess", { ...good, items: [{ ...good.items[0], unexpected: true }] }],
  ] as const) test(`${label}: rejects ${reason} without passing unknown input`, async () => {
    const result = await adapted["~standard"].validate(invalid);
    assert.ok(result.issues?.length);
    await assert.rejects(() => Effect.runPromise(decode(tool, invalid, true)), /Invalid arguments/);
    await assert.rejects(() => Effect.runPromise(Schema.decodeUnknownEffect(inputSchema(Schema))(invalid, { onExcessProperty: "error" })));
  });
}

test("all typed Rings declarations, including native decision tools, use the input adapter", async () => {
  const plugin = await readFile(join(process.cwd(), "src/plugin.ts"), "utf8");
  assert.equal((plugin.match(/input: toolInput\(/g) ?? []).length, 27);
  assert.match(plugin, /name: "decision_ask"[\s\S]*?input: toolInput\(Schema\.Struct/);
  assert.match(plugin, /name: "decision_open"[\s\S]*?input: toolInput\(decisionInput\)/);
  assert.match(plugin, /name: "handoff"[\s\S]*?input: toolInput\(Schema\.Struct/);
  assert.doesNotMatch(plugin, /input: Schema\.Struct\(/);
});
