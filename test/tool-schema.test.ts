import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Effect, Schema } from "effect";
import * as Runtime from "@opencode/core/tool/runtime";
import { toolInput } from "../src/tool-schema.js";

// A real second module copy, not a fake AST/class. Ancestor dependencies remain
// available; no installation, dependency symlink, or host runtime patch is used.
const artifacts = join(process.cwd(), ".artifacts/installed-admission-review");
await mkdir(artifacts, { recursive: true });
const root = await mkdtemp(join(artifacts, "tool-schema-unit-"));
const ownEffect = join(root, "node_modules/effect");
await cp(dirname(dirname(fileURLToPath(import.meta.resolve("effect")))), ownEffect, { recursive: true });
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

test("all sixteen typed Rings declarations, including direct control, use the input adapter", async () => {
  const plugin = await readFile(join(process.cwd(), "src/plugin.ts"), "utf8");
  assert.equal((plugin.match(/input: toolInput\(Schema\.Struct\(/g) ?? []).length, 16);
  assert.doesNotMatch(plugin, /input: Schema\.Struct\(/);
});
