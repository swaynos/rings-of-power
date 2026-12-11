import { Rpc } from "@opencode/plugin/rpc";

/** Read-only transport. The engine remains the only coordination state writer. */
export const Council = Rpc.define({
  id: "rings-of-power",
  methods: {
    council: {
      input: { type: "object", properties: { sessionID: { type: "string" } }, required: ["sessionID"], additionalProperties: false },
      output: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
    },
    doctor: {
      input: { type: "object", properties: { sessionID: { type: "string" } }, additionalProperties: false },
      output: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
    },
  },
  events: {},
});
