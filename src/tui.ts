import { Plugin } from "@opencode/plugin/tui";
import { setupNativeStop } from "./native-stop.js";
import { setupCouncil } from "./council-view.js";
import { setupCommandOutcomes } from "./command-view.js";

export default Plugin.define({ id: "rings-of-power.tui", setup(ctx) { setupNativeStop(ctx); setupCouncil(ctx); setupCommandOutcomes(ctx); } });
