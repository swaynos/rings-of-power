# Differences from Build

Ash nazg retains native Build tools, native subagents, and your OpenCode
permissions. Rings adds no custom file sandbox, tool allowlist, file lock, or
review hold.

## Retained controls

| Control | Exact effect | Reason | How to proceed |
|---|---|---|---|
| Internal role visibility | Only `ash-nazg` is human-selectable; the six `rings-*` roles are hidden subagents. | One clear human entry point. | Delegate through native `subagent` by agent ID or consult reviewers with `tools.rings.review`. |
| Native permissions | Native `subagent` enforces OpenCode rules; `tools.rings.review` asserts `subagent` permission for `rings-<perspective>` and forwards caller session rules when creating a reviewer session. | Reviews and subagents must respect configured OpenCode permissions. | Configure global, agent, or session rules in OpenCode as usual. |
| Stop state | Stopping a controller interrupts owned descendants and blocks child-completion wakeups until a new prompt arrives. | Stop should stop background work rather than immediately waking the parent. | Send a new prompt to resume, or run `/rings-stop` when a controller is idle. |
| Reviewer identity per controller | `tools.rings.review` reuses the perspective session whose `parentID` matches the calling controller. | Preserve enduring Nenya, Vilya, and Narya context within one workflow without leaking across unrelated workflows. | Prompt from the owning controller to continue that perspective's review thread. |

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
  sessions in OpenCode and stop them when needed.

See [usage and evaluation scenarios](scenarios.md) for real-model comparisons.
