# Implementation status

This project is not yet a usable orchestration system.

The local uncommitted preview uses Node.js 24 and a separate SQLite ledger.
It does not follow the revised persistence decision. Replace it before
OpenCode integration proceeds. The preview is not included in the
documentation commit.

The preview stores goal revisions,
assignment reservations, session associations, result events, conflicts, and
checks. The initial concurrency limit is one active attempt per ledger. A goal
revision marks active work for reconciliation. Cancellation is a request, not
proof of termination. Non-ready results also require reconciliation because a
report does not prove that the session has stopped.

The target uses OpenCode-managed storage and a shared in-server coordinator.
That target has not been implemented or validated. The preview's six passing
tests do not prove the target's storage or coordination behavior.

## Compatibility observations

On November 15, 2026, the local `opencode --version` reported `2.3.0`.
The active catalog listed Astra, Sol, Luna, and Terra with the intended
variants. These observations do not establish plugin compatibility, actual
request routing, permission enforcement, or cost accounting.

## Known gaps

- There is no OpenCode plugin, dispatch adapter, or agent profile.
- Managed plugin storage, shared coordination, and reload handover are not
  implemented.
- No process, session, or external-effect reconciliation is implemented.
- The ledger does not validate artifact references or prove check results.
- A passing check does not mark a task verified.
- The preview does not provide a complete task lifecycle, task ownership,
  acceptance, delivery, or durable decision history.
- The database does not isolate records from a worker with host access.
- Usage is supplied by the caller. It is not connected to instrumentation.
- Reservations are soft bookkeeping, not pre-request spending enforcement.
- The CLI is a diagnostic preview, not the planned operational interface.

Do not use this code as a security boundary or for production orchestration.
