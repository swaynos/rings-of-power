# Differences from Build

Ash nazg retains native Build tools, native subagents, and your OpenCode
permissions. Rings adds no custom file sandbox, tool allowlist, file lock, or
review hold.

## Retained controls

| Control | Exact effect | Reason | How to proceed |
|---|---|---|---|
| Internal role visibility | Only `ash-nazg` is human-selectable; the six `rings-*` roles are hidden subagents. | One clear human entry point. | Delegate through `tools.rings` or by agent ID. |
| Native permissions | `rings_delegate` checks caller delegation permission and forwards session-level rules to new child sessions. | Delegation should respect configured session and `rings_delegate` rules. | Configure global, agent, or session rules in OpenCode as usual. |
| Stop state | Stopping a controller interrupts owned descendants and blocks child-completion wakeups until a new prompt arrives. | Stop should stop background work rather than immediately waking the parent. | Send a new prompt to resume, or run `/rings-stop` when a controller is idle. |
| Assignment ownership | `rings_wait` and session-continuing `rings_delegate` require a session owned by the caller. | Avoid steering or joining an unrelated session by mistake. | Call from the owning controller or start a new assignment. |

## Operational notes

- Native tools own all file reads, targeted edits, writes, and shell commands.
  When parallel builders touch overlapping files, coordinate responsibilities in
  their assignment prompts or use separate git worktrees.
- Native Stop on an already idle controller does not emit an execution interrupt;
  use `/rings-stop` to cancel still-running descendants.
- Global OpenCode permissions apply across all profiles. If you added custom
  rules only on the `build` agent profile, add the same rules to `ash-nazg` (or
  globally) if you want them enforced there too.
- There is no automatic stalled-job timeout or token budget cap; inspect active
  sessions with `/rings-status` and stop them when needed.

See [usage and evaluation scenarios](scenarios.md) for real-model comparisons.
