# Open-ended coordination

Coordination gives agents background assignments and distinct advisory
perspectives without adding custom permission gates or holds.
`ash-nazg` is the human entry point; the six `rings-*` roles are hidden
subagents with full native tools.

## Delegation discovery

The hidden internal profiles are advertised selectively in native `subagent`
descriptions: Ash nazg sees worker, owner, and Wizard; owners see worker.
The enrichment runs on context, compaction, and generation requests, preserves
native entries, and never rewrites calls or model choices. Elven reviews still
use `tools.rings.review` for persistent identities. Native permissions and
nesting limits apply even when a role is advertised.

## Goals and prompts

Ordinary prompts need no special command. Pass clear plain-text objectives,
constraints, and relevant context in each delegation or review prompt.

## Owners and builders

- Native `subagent` starts a fresh `rings-worker` for a bounded assignment or a
  `rings-owner` for a multi-task sub-goal outcome (`experimental.subagent_depth >= 2`
  allows an owner to delegate nested tasks to `rings-worker`).
- Pass `sessionID` to native `subagent` to continue an existing owner or request
  rework in the same builder session.
- OpenCode records native child outcomes, `parentID` links, and per-session
  token and cost usage.

## The Three

| Perspective | Agent | Focus |
|---|---|---|
| Nenya | `rings-nenya` | Essential value and simplicity over clutter. |
| Vilya | `rings-vilya` | Sound reasoning, assumptions, and failure modes. |
| Narya | `rings-narya` | Cohesion, boundaries, and comprehensibility. |

`tools.rings.review` accepts `prompt` (non-empty plain text) and optional
`perspective` (`"nenya"` default, `"vilya"`, or `"narya"`). Each perspective
automatically reuses its session per controller (`parentID`) so prior context
and tradeoffs carry forward. Findings are advisory.

## Wizards

Delegate to `rings-wizard` with native `subagent` (without `sessionID`) for a
concrete deadlock. Supply the objective, competing proposals, and disputed
premise in plain text so a fresh Wizard can check ground truth in the codebase
and recommend the side backed by evidence.

## Operational limits

See [differences from Build](limitations.md) for permissions, parallel edits,
and Stop behavior, and [scenarios](scenarios.md) for evaluation exercises.
