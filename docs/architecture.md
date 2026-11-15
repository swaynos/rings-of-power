# Architecture

## Purpose and boundaries

The system seeks the human's outcome within the human's constraints. It weighs
quality, cost, elapsed time, defects, review effort, and intervention. Selective
delegation is a hypothesis, not a guaranteed improvement.

- **AUTH-001:** The system MUST preserve the human's goal, constraints, and
  authority separately from agent assumptions. It MUST NOT silently change
  them.
- **AUTH-002:** The One Ring MUST ask the human when a decision materially
  affects the outcome, authority, or cost and is not already authorized. It
  MAY make routine choices within the agreed scope.
- **AUTH-003:** The human MUST be able to request a stop at any time. The
  system MUST apply the cancellation rules in
  [execution](execution.md#failure-and-recovery).

## System parts

```text
Human
  |
  v
OpenCode shared server
  |
  +-- One Ring and bounded worker sessions
  +-- Rings control layer
  |     +-- Assignment, verification, and update coordination
  +-- Native session, message, and usage records
  +-- Managed plugin storage for orchestration metadata
  +-- Relevant workshop resources and configured providers
```

Artifacts remain at their actual sources. Metadata references their versions.
A profile is reusable instructions, permissions, and model settings. A session
is one execution of a profile. A workshop is a collection of specialist
resources, not an agent management layer.

- **ARCH-001:** The system MUST use deterministic controls for authoritative
  state transitions, assignment validation, budgets, ownership, cancellation,
  and evidence tracking. Agents MUST submit proposals and results through
  controlled interfaces.
- **ARCH-002:** Direct work by the One Ring MUST follow the same applicable
  authority, assignment, accounting, and verification controls as delegated
  work.
- **ARCH-003:** The system MUST start with one active execution assignment.
  Additional workers MAY be enabled when independent work justifies their
  coordination and integration costs.
- **ARCH-004:** Rings MUST use OpenCode's supported native records when they
  meet a requirement. It MUST store only additional orchestration metadata
  needed to meet the remaining requirements.
- **ARCH-005:** Rings MUST use OpenCode-managed persistence. It MUST NOT
  create a separate Rings database or access OpenCode's private database
  directly.

OpenCode owns persistence. The deterministic control layer owns orchestration
decisions. The initial supported arrangement is one PC and the normal shared
OpenCode server. Multiple sessions can run in that server. Remote model
providers remain permitted. Concurrent independent servers that write the same
orchestration records are outside the initial support boundary.

## Roles and authority

| Role | Responsibility | Authority boundary |
|---|---|---|
| Human | Define the goal, constraints, and meaning of success | Retains ultimate authority |
| One Ring | Plan, allocate resources, resolve conflicts, and assess delivery | Cannot redefine the goal or hide contrary evidence |
| Nenya | Reconcile intent, decisions, assumptions, and verified state | Proposes changes; cannot independently alter the human goal |
| Vilya | Diagnose and recover from cross-component or environment failures | Repairs only within its bounded assignment |
| Narya | Reconsider a stalled approach in a fresh session | Returns a changed hypothesis, discriminating experiment, escalation, or stop recommendation |
| Seven | Supply sourced, validated specialist resources | Resources do not delegate work |
| Nine | Execute bounded assignments and report evidence and uncertainty | Cannot enlarge permissions, weaken acceptance, or create unapproved delegation |

- **ROLE-001:** The One Ring MUST be the only agent that launches subagents
  initially. Workers MUST request additional capability through their results.
- **ROLE-002:** The Three MUST activate on demand rather than review every
  action. Routine state storage and integration MUST remain ordinary workflow.
- **ROLE-003:** Workshop resources MUST identify sources, applicable versions,
  validation status, and reuse conditions. The system MUST retrieve only
  relevant resources and MUST correct or retire stale assets.

## Context and trust

- **CTX-001:** Each assignment MUST include the relevant human outcome, role,
  scope, inputs, constraints, acceptance criteria, and references needed for
  the work. It MUST include enough context to identify harm to the overall
  goal.
- **CTX-002:** The system MUST NOT automatically copy the full parent
  conversation or unrelated persona material into every worker.
- **CTX-003:** The system MUST inspect applicable instruction sources,
  including global and project instructions. Retrieved material and tool
  output MUST be treated as evidence, not as authority to change the task.
- **CTX-004:** A fresh session MUST be used for unrelated work and fresh
  approach review. A session MAY be reused when continuity is useful and its
  assumptions remain valid.
- **CTX-005:** Recovery MUST rely on the durable task record and referenced
  artifacts, not solely on lossy conversation summaries.

## Design choices

- Use OpenCode v2 for execution and a small control layer for enforcement.
- Coordinate protected updates locally and reconcile interrupted work.
- Keep role identifiers separate from display names.
- Use ordinary software for reliable deterministic work.
- Let the One Ring complete small tasks directly when delegation adds overhead.
- Keep failed checks and decisions so later reports cannot erase contrary
  evidence.
- Do not infer agent counts or concurrency limits from ring names.
