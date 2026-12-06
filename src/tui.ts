import { Plugin } from "@opencode/plugin/tui";
import { setupNativeStop } from "./native-stop.js";

export default Plugin.define({
  id: "rings-of-power.tui",
  setup: (ctx) => setupNativeStop(ctx),
});
