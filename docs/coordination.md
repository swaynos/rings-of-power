# Open-ended coordination

Coordination gives agents shared context, background assignments, and distinct
advisory perspectives without adding custom permission gates or holds.
`ash-nazg` is the human entry point; the six `rings-*` roles are hidden
subagents with full native tools.

## Goals and plans

Ordinary prompts need no special command. Optionally run `/rings-goal` with a
plain-text objective to record or revise the goal in the current session.

Use `rings_plan` to read or update the shared `goal`, `plan`, and advisory
`notes` (`{ goal?, plan?, note? }`). Revisions are stored per root workflow and
propagated to child assignments through session instructions.

## Owners and builders

- `rings_delegate` starts a background `rings-worker` (or `agent: "rings-owner"`
  for a multi-task sub-goal owner), or continues an owned session via `sessionID`.
- Optional `files`, `references`, and `checks` fields are working notes.
- `rings_wait` joins an owned session and returns its native outcome, usage, and
  final assistant message.
- `rings_status` (and `/rings-status`) lists workflow sessions, outcomes, and
  token/cost totals without a model request.

## The Three

| Perspective | Agent | Focus |
|---|---|---|
| Nenya | `rings-nenya` | Essential value and simplicity over clutter. |
| Vilya | `rings-vilya` | Sound reasoning, assumptions, and failure modes. |
| Narya | `rings-narya` | Cohesion, boundaries, and comprehensibility. |

`rings_review` accepts `task`, optional `perspective` (`"nenya"` default), and
optional `sessionID`. Each perspective reuses its session per controller so
prior context and tradeoffs carry forward. Findings are advisory.

## Wizards

`rings_resolve` starts a fresh `rings-wizard` session for a concrete deadlock.
Supply the objective, competing proposals, and disputed premise so the Wizard
can check ground truth in the codebase and recommend the side backed by evidence.

## Operational limits

See [differences from Build](limitations.md) for permissions, parallel edits,
and Stop behavior, and [scenarios](scenarios.md) for evaluation exercises.
