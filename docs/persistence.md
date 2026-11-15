# Persistence and update coordination

OpenCode owns persistence. Rings uses supported OpenCode interfaces. Rings does
not maintain a separate database or write OpenCode's private database.

## Record ownership

| Information | Authoritative source |
|---|---|
| Session identity and native execution state | OpenCode session records |
| Conversation and tool history | OpenCode message records |
| Reported model usage | Available OpenCode usage records |
| Goal revisions and acceptance criteria | Orchestration metadata in managed plugin storage |
| Assignment-to-session relationship | Orchestration metadata referencing native IDs |
| Budget reservations | Orchestration metadata |
| Verification decisions | Orchestration metadata with evidence references |
| Source artifacts | Their actual files, commits, or supported native artifact records |

Reuse native records when they meet the requirement. Do not duplicate
transcripts or make a second usage history authoritative. Validate the
availability, completeness, and retention of native records for the pinned
release. A file path alone does not identify an artifact version.

## Storage contract

The checked OpenCode `2.3.0` plugin storage interfaces expose `get`, `set`,
`remove`, and `scan`. They store JSON values scoped to a plugin. The supported
interface does not expose a multi-operation transaction or conditional update.
This does not establish that individual writes are unsafe. It also does not
establish their behavior under every crash or storage failure.

- **PERSIST-001:** Rings MUST store additional orchestration metadata through
  supported OpenCode-managed interfaces. It MUST link that metadata to native
  project, session, message, and artifact identities where applicable.
- **PERSIST-002:** Rings MUST version its metadata. It MUST reject unsupported
  formats without overwriting them.
- **PERSIST-003:** The controller MUST preserve required history and make
  corrections traceable. It MUST NOT assume that plugin storage is inherently
  immutable.

Keep related reservation and transition fields in one protected update. Do
not treat independent writes to several keys as one atomic change. Avoid an
unbounded single record containing all history. The initial layout and its
retention approach require integration tests.

## Protected updates

- **PERSIST-004:** Every mutation of a shared orchestration resource MUST use
  the same coordinator for that resource. This includes tools, commands,
  events, cancellation, recovery, and usage reconciliation.
- **PERSIST-005:** The coordinator MUST protect the complete read, validation,
  and save sequence. It MUST release the lock after success or failure.
- **PERSIST-006:** A cancelled operation waiting for the lock MUST NOT apply
  its mutation later.
- **PERSIST-007:** The controller MUST NOT dispatch work when the state save
  failed or its outcome is unknown. It MUST reconcile an uncertain save before
  retrying.

For each protected update:

1. Acquire the shared lock.
2. Read the current record.
3. Validate identity, authority, revision, and limits.
4. Construct the next state.
5. Save related fields together.
6. Release the lock.

Do not hold the lock during model execution or a long-running check. A mutex
prevents overlapping updates within its scope. It does not make a storage
write and an external action one transaction.

## Coordinator scope

Use a shared asynchronous coordinator inside the OpenCode server. The
intended Effect implementation uses a semaphore with one permit. All
handlers that address the same resource must share the same semaphore. A
semaphore created independently in each handler provides no mutual exclusion.
The exact API and sharing mechanism require tests against the pinned host.

A goal budget needs goal-level coordination. A project-wide worker limit needs
project-level coordination. A shared workspace needs resource-level
coordination. One broader coordinator is acceptable when it covers all relevant
resources. Avoid unnecessary lock hierarchies.

- **PERSIST-008:** The coordinator MUST cover the full scope of each protected
  resource, including relevant plugin instances in the supported server.
- **PERSIST-009:** On reload, the controller MUST stop accepting mutations and
  finish or reconcile in-flight updates before a replacement can write the
  same records.

The initial boundary is one PC using the normal shared server. An in-process
lock does not coordinate independent server processes. Simultaneous
independent servers writing the same orchestration records are not supported.
Do not claim cross-process exclusion without an additional supported mechanism.

## Failure, recovery, and retention

An update lock supplies exclusive access, not crash recovery. The controller
must reconcile saved intent with native execution records before resuming work.
It must retain uncertainty when it cannot establish the outcome.

- **PERSIST-010:** Before new dispatch after restart or uncertain interruption,
  the controller MUST reconcile applicable metadata with native sessions and
  unresolved effects. Missing native records MUST be reported, not treated as
  success.
- **PERSIST-011:** The project MUST test and document metadata retention,
  export, and deletion behavior for plugin unload, reload, session deletion,
  goal completion, and explicit deletion.

Do not assume plugin storage follows the lifecycle of an associated session.
Use native IDs as references, not as proof that a referenced record still
exists.
