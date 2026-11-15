# Execution and control

## Lifecycle

The harness owns transitions. A task describes the overall unit of work. An
attempt describes one execution. Worker reports are inputs to state decisions,
not decisions themselves.

- **STATE-001:** The harness MUST validate transitions against the current
  task, attempt, and goal revision. It MUST record the event and reason.
- **STATE-002:** An idle session MUST NOT by itself mark an attempt or task
  complete. The harness MUST reconcile the session and request or record a
  valid result.
- **STATE-003:** A failed check MUST remain recorded. A bounded repair MUST use
  a new attempt and MUST NOT silently convert failure into success.
- **STATE-004:** Delivery and human acceptance MUST be recorded separately.
  The system MUST NOT fabricate human acceptance.
- **STATE-005:** A new human goal revision MUST trigger assessment of affected
  work. The harness MUST stop or supersede invalid work. It MUST assess older
  results before reuse.

### Task transitions

| Current state | Event | Preconditions | Next state | Recorded evidence |
|---|---|---|---|---|
| Queued | Dispatch confirmed | Valid assignment, ownership, reservation, and native session | Running | Dispatch intent and session reference |
| Running | Valid ready result | Matching active attempt | Ready for verification | Result and references |
| Ready for verification | Checks pass | Current goal and artifact versions | Verified | Verification record |
| Ready for verification | Check fails | Check result recorded | Failed | Failed check |
| Queued, Running, or Ready for verification | Blocker or failure | Reason known | Blocked or Failed | Reason and relevant evidence |
| Blocked or Failed | Authorized repair | New bounded attempt and capacity | Queued | Repair decision and assignment |
| Any nonterminal state | Cancellation confirmed | Active effects reconciled | Cancelled | Cancellation and reconciliation |
| Any nonterminal state | Goal change invalidates work | Relevance assessed | Superseded | Revision and decision |

Verified, Cancelled, and Superseded are terminal for this task. A new goal
revision or later repair can require a new task. A verification invalidated by
an artifact change remains a historical record; create or reopen work through a
new task rather than altering that record. Delivery and human acceptance are
separate records, not task states.

### Attempt transitions

| Current state | Event | Preconditions | Next state | Recorded evidence |
|---|---|---|---|---|
| Queued | Dispatch confirmed | Reservation, scope, and native session valid | Running | Dispatch intent and session reference |
| Running | Valid ready result | Identity matches | Ready for verification | Result |
| Ready for verification | Verification | Checks completed | Verified or Failed | Check outcomes |
| Queued, Running, or Ready for verification | Blocker, failure, or cancellation | Reason recorded and active execution reconciled | Blocked, Failed, or Cancelled | Result and reconciliation |
| Any nonterminal state | Work invalidated | Revision or ownership decision | Superseded | Decision and evidence |

Verified, Blocked, Failed, Cancelled, and Superseded are terminal attempt
states. A retry or repair uses a new attempt. Cancellation remains pending
until active execution and uncertain effects are reconciled.

## Dispatch and protected updates

All shared state mutations use the coordinator in
[persistence](persistence.md#protected-updates). The controller does not hold
the lock while a model or long-running check executes.

- **STATE-006:** Before a worker starts, the controller MUST save the valid
  assignment, reservation, ownership, and dispatch intent. It MUST NOT start
  work when that save fails or its outcome is unknown.
- **STATE-007:** The controller MUST record the native session relationship.
  If dispatch is interrupted or its outcome is unknown, it MUST reconcile the
  session and saved intent before another launch.
- **STATE-008:** A worker report MUST NOT by itself establish that its session
  or tool processes have stopped. The controller MUST retain applicable
  capacity and ownership until execution is reconciled.

The intended dispatch sequence saves the dispatch intent, releases the lock,
creates or identifies the native session, records its association, and admits
the assignment. Validate the exact sequence against the pinned runtime.
Storage and session operations do not form one transaction.

## Budgets

- **BUD-001:** The harness MUST account for orchestration, workers, summaries,
  compaction, checks, tools, retries, and repair at task and goal level.
- **BUD-002:** Before dispatch, the harness MUST atomically reserve child
  capacity from the remaining goal budget. It MUST reserve capacity for
  verification and delivery.
- **BUD-003:** The harness MUST reconcile reservations with measured usage. If
  usage is delayed or unavailable, it MUST retain a conservative unresolved
  reservation and expose uncertainty rather than assume zero usage.
- **BUD-004:** The system MUST describe a budget as soft unless it can enforce
  limits before billable requests and bound in-flight exposure. It MUST expose
  any remaining unbounded exposure.

After restart, unresolved reservations remain held until usage or a documented
reconciliation decision resolves them. Do not treat OpenCode step limits as
complete monetary limits.

For `BUD-002`, the coordinator protects the capacity check and the save of the
reservation and dispatch decision. This prevents competing updates within
the supported coordinator scope. It does not establish a hard monetary limit
or an atomic transaction with a model request.

## Ownership and integration

- **OWN-001:** Concurrent source writers MUST use separate work areas and a
  controlled integration sequence. The integrated result MUST be checked.
- **OWN-002:** The harness MUST assign ownership or serialize changes to
  shared resources, including databases, browser sessions, and cloud
  resources. Separate directories alone are not sufficient.
- **OWN-003:** Before splitting tightly connected work, the One Ring MUST
  define interfaces and acceptance conditions. It SHOULD consolidate work if
  coordination costs exceed its benefit.

## Failure and recovery

- **FAIL-001:** The system MUST bound retries for transient failures and use
  delay. It MUST stop identical reasoning attempts that add no evidence.
- **FAIL-002:** Before retrying an action with an external effect, the harness
  MUST reconcile its outcome. A timeout or interrupted process MUST NOT be
  treated as proof of failure.
- **FAIL-003:** On cancellation, the harness MUST stop new dispatches, address
  active sessions and tool processes, and reconcile their outcomes. It MUST NOT
  let late reports restart cancelled work.
- **FAIL-004:** On restart, the harness MUST reconcile saved state with
  sessions, processes, artifacts, reservations, and uncertain external
  effects. It MUST NOT blindly replay actions.
- **FAIL-005:** The harness MUST retain stale and late results as historical
  evidence. It MUST NOT apply them to current work without an explicit
  relevance and authority assessment.

If an external outcome remains unknown, record the uncertainty and block the
affected action. Request human input when the uncertainty exceeds authorized
scope. A cancellation request is not confirmation that a process has stopped.
Escalation, Narya, or a blocker report can replace repeated reasoning attempts.
After reload or restart, reconcile pending dispatches and native sessions
before accepting new work. Preserve unresolved reservations and ownership.
