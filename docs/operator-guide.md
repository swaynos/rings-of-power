# Operator guide

This is a development plugin, not an accepted release.

## Install

Use Node.js 24 or later and OpenCode `>=2.3.0` (tested against the `2.3.0` SDK).

```sh
npm ci --ignore-scripts
npm run build
```

Merge [the example](../examples/opencode.jsonc) into your project or global
OpenCode configuration, replacing the plugin path while keeping your existing
permissions and default agent. Select **Ash nazg - coordinator** (`ash-nazg`); OpenCode
reloads configuration automatically (or run `/reload`).

## Choose role models

Set `agents.<agent-id>.model` in `opencode.jsonc` (`provider/model` or
`provider/model#variant`). See [the model override example](../examples/coordination.jsonc).

| Display name | Agent identifier |
|---|---|
| Ash nazg - coordinator | `ash-nazg` |
| Nine - worker | `rings-worker` |
| Seven - owner | `rings-owner` |
| Nenya - value | `rings-nenya` |
| Vilya - reasoning | `rings-vilya` |
| Narya - cohesion | `rings-narya` |
| Wizard - tie-breaker | `rings-wizard` |

Use the agent identifier, not its display name, in configuration and delegation.
For example, set `agents.rings-owner.model` for Seven. Omit a subagent's
`model` to inherit the parent session's model.

Ash nazg's native `subagent` catalog includes `rings-worker`, `rings-owner`,
and `rings-wizard`. Owners see `rings-worker`. Delegate by agent ID without
adding a model override: OpenCode applies that role's configured model.
`general` remains available and inherits the parent's model unless configured
otherwise. The catalog describes roles; it is not a permission grant.

The active session's selected model takes precedence over an agent's default.
Changing a profile does not retarget existing child sessions. Verify role-model
changes with fresh children and inspect their actual assistant-message models.
Keeping Astra as coordinator therefore still produces Astra coordination turns;
the role catalog fixes child selection, not the coordinator model.

## Work

Describe the outcome you want and any real constraints:

```text
Fix the invoice discount calculation. Keep the public API unchanged.
Investigate, implement, and run relevant checks.
```

Ash nazg can work directly, delegate bounded tasks or sub-goals through native
`subagent` (`rings-worker`, `rings-owner`, `rings-wizard`), and consult
persistent Elven reviewers through `tools.rings.review`:

```js
return await tools.rings.review({
  perspective: "vilya",
  prompt: "Check whether invoice discount edge cases hold before tax."
})
```

Pass `sessionID` to native `subagent` when continuing an owner or requesting
rework in the same builder session.
See [coordination](coordination.md) for reviewer lifetimes and Wizard
investigations, and [scenarios](scenarios.md) for starter projects.

## Status and Stop

- `/rings-doctor` runs a zero-model-call health check of plugin version, runtime compatibility, live profiles, tools, and commands.
- Doctor reports intended catalog additions and agent/session model settings.
  These are configuration checks, not proof of delivery to a provider or model
  availability. Integration tests capture the actual provider-request catalog.
- Native OpenCode session views report child sessions, outcomes, and token/cost usage.
- Native Stop on an active controller interrupts owned descendants and suppresses
  child-completion restarts until you send a new prompt.
- The terminal extension handles native Stop when a Rings controller is idle but descendants still run.
  Press the configured Stop shortcut twice within 1.5 seconds.
  The first press requests confirmation. The second cancels the workflow without a model request.
  Native dialogs and active-session controls retain priority.
- `/rings-stop` remains the fallback for clients without the terminal extension.
- The native subagent picker can interrupt one selected worker.
  This is not a workflow stop; its completion notice can start another coordinator turn.

See [differences from Build](limitations.md) for operational notes.
