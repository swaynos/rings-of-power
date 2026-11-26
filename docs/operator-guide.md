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
permissions and default agent. Select **Ash nazg** (`ash-nazg`); OpenCode
reloads configuration automatically (or run `/reload`).

## Choose role models

Set `agents.<agent-id>.model` in `opencode.jsonc` (`provider/model` or
`provider/model#variant`). See [the model override example](../examples/coordination.jsonc).

| Role | Agent identifier |
|---|---|
| Coordinator | `ash-nazg` |
| Builder | `rings-worker` |
| Durable owner | `rings-owner` |
| The Three | `rings-nenya`, `rings-vilya`, `rings-narya` |
| Independent investigator | `rings-wizard` |

Omit `model` to inherit native model selection.

## Work

Describe the outcome you want and any real constraints:

```text
Fix the invoice discount calculation. Keep the public API unchanged.
Investigate, implement, and run relevant checks.
```

Ash nazg can work directly or delegate through native subagents or `tools.rings`:

```js
return await tools.rings.delegate({
  task: "Correct invoice discounts and add relevant regression tests."
})
```

Join background work when its result is needed:

```js
return await tools.rings.wait({ sessionID: "ses_..." })
```

Pass `sessionID` back to `delegate` for rework in the same session. Optional
`files`, `references`, and `checks` are working notes, not restrictions.
See [coordination](coordination.md) for `rings_plan`, `rings_review`, and
`rings_resolve`, and [scenarios](scenarios.md) for starter projects.

## Status and Stop

- `/rings-doctor` reports plugin capabilities and runtime version with zero model calls.
- `/rings-status` reports owned sessions, native outcomes, and token/cost usage.
- Native Stop on an active controller interrupts owned descendants and suppresses
  child-completion restarts until you send a new prompt.
- `/rings-stop` cancels owned descendants when the controller is already idle.

See [differences from Build](limitations.md) for operational notes.
