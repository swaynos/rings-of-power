import { JsonSchema, Schema } from "effect";

/** Keep an input AST in its owning Effect parser across native plugin copies.
 * Effect 4.1.0's private parser sentinels are not interchangeable between copies.
 * Standard Schema is a supported native Tool.ValueSchema, not a validation bypass.
 * Input-only: output codecs may need encoding rather than decoding.
 */
export function toolInput<S extends Schema.ConstraintDecoder<unknown>>(schema: S) {
  const validator = Schema.toStandardSchemaV1(schema, { parseOptions: { onExcessProperty: "error" } });
  const render = (value: Schema.Constraint, target: string): JsonSchema.JsonSchema => {
    const document = Schema.toJsonSchemaDocument(value, { onExcessProperty: "error" });
    if (target === "draft-2020-12") return {
      ...document.schema,
      ...(Object.keys(document.definitions).length ? { $defs: document.definitions } : {}),
    };
    if (target === "draft-07") {
      const legacy = JsonSchema.toDocumentDraft07(document);
      return { ...legacy.schema, ...(Object.keys(legacy.definitions).length ? { definitions: legacy.definitions } : {}) };
    }
    throw new Error(`Unsupported Standard JSON Schema target: ${target}`);
  };
  return {
    "~standard": {
      ...validator["~standard"],
      jsonSchema: {
        input: ({ target }: { target: string }) => render(schema, target),
        output: ({ target }: { target: string }) => render(Schema.toType(schema), target),
      },
    },
  };
}
