# Contracts

These contracts describe logical records. They do not define SQL tables or
OpenCode API payloads. Identifiers are opaque, unique strings unless noted.
Timestamps use an unambiguous UTC representation.

## Messages

- **CON-001:** Every assignment MUST include the fields in the assignment
  table. Every result MUST include the fields in the result table.
- **CON-002:** The harness MUST validate required fields, allowed values,
  identities, and references before routing a message. It MUST reject a
  malformed message without advancing the task.
- **CON-003:** A structurally valid result MUST NOT by itself establish that
  the task is verified or the human goal is accepted.
- **CON-004:** An attempt MUST identify one task and one goal revision. A task
  MAY have multiple attempts. Each attempt MUST have a distinct identity.

### Assignment

| Field | Type and validation | Meaning |
|---|---|---|
| `task_id` | Required identifier; references an existing task | Unit of work |
| `attempt_id` | Required unique identifier; belongs to the task | Execution identity |
| `goal_revision` | Required identifier; references the task's applicable revision | Governing intent |
| `outcome` | Required nonempty text | Requested result and relationship to the human goal |
| `inputs` | Required list; entries identify sources and versions; may be empty | Inputs and dependencies |
| `scope` | Required object with allowed changes, tools, resources, and authority | Execution boundaries |
| `acceptance` | Required nonempty list of checks or evidence | Criteria that cannot be weakened by the worker |
| `limits` | Required object with budget and stop conditions; deadline optional | Resource and time boundaries |
| `output` | Required nonempty description | Required artifact and result format |

### Result

| Field | Type and validation | Meaning |
|---|---|---|
| `task_id`, `attempt_id`, `goal_revision` | Required identifiers; must match the assignment | Work addressed |
| `status` | Required enum: `ready`, `blocked`, `failed`, `cancelled` | Worker's reported state |
| `result` | Required nonempty text | What was produced or discovered |
| `evidence` | Required list of resolvable references; may be empty with explanation | Versions, checks, sources, or logs |
| `uncertainty` | Required list; may be empty | Assumptions, limitations, and unchecked behavior |
| `next_decision` | Optional text; required when a blocker needs a decision | Requested decision or information |

`ready` means ready for verification. A result may report evidence of checks,
but the harness must assess that evidence. Runtime instrumentation supplies
usage; a worker's estimate is not authoritative.

## Records

- **REC-001:** The harness MUST preserve immutable goal revisions, assignments,
  attempts, results, decisions, and events. Corrections MUST be traceable.
- **REC-002:** An evidence record MUST identify its source, relevant goal
  revision, and artifact version or other subject. A mutable path alone MUST
  NOT identify an artifact version.
- **REC-003:** The harness MUST record verification outcomes, checks, and
  their subjects. It MUST retain failed checks and superseded evidence.
- **REC-004:** The harness MUST record task dependencies, ownership,
  and reservations with links to their governing task or goal. It MUST link
  measured usage to native usage records when available.
- **REC-005:** Event and attempt identifiers MUST be unique. Repeated delivery
  of the same event MUST NOT repeat effects or transitions. A different
  payload with the same identity MUST be recorded as a conflict and MUST NOT
  be applied automatically.

Native session state and orchestration task state are distinct. A worker result
remains a proposal even when OpenCode stores it. Native records are
authoritative for the execution facts they contain.

Records reference the applicable OpenCode session and message or tool call,
project or location, and artifact identity when available. Additional metadata
identifies its format version. The controller preserves history and makes
corrections traceable. Generic JSON storage is not inherently immutable.
See [persistence](persistence.md) for ownership and update rules.

## Illustrative messages

These examples are not executable OpenCode payloads. References are illustrative.

```yaml
assignment:
  task_id: task-1
  attempt_id: attempt-1
  goal_revision: goal-1
  outcome: Summarize the supplied document for the human goal.
  inputs: [source-1@version-1]
  scope:
    changes: [summary.md]
    tools: [read, write]
    resources: [workspace-1]
    authority: Create the summary only.
  acceptance: [Summary covers the supplied document.]
  limits:
    budget: {unit: tokens, amount: 10000}
    stop_conditions: [Source is unavailable.]
  output: summary.md and a result message
```

```yaml
result:
  task_id: task-1
  attempt_id: attempt-1
  goal_revision: goal-1
  status: ready
  result: Created the summary.
  evidence: [summary.md@digest-1, source-1@version-1]
  uncertainty: [Coverage has not been independently checked.]
```

```yaml
result:
  task_id: task-1
  attempt_id: attempt-1
  goal_revision: goal-1
  status: blocked
  result: The source is unavailable.
  evidence: []
  uncertainty: [The source content is unknown.]
  next_decision: Provide an accessible source.
```

A result without `attempt_id` is rejected. A repeated event with the same
identity and payload is recorded once and has no repeated effect. A result for
an older goal revision is retained as evidence; it cannot advance current work
until relevance is assessed under the execution rules.
