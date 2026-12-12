# Storage growth and independent recovery results

## Cause and repair

The controlled 100-byte message workload reproduced growing full-projection
snapshots in every event. At 100/200/400 messages the baseline retained
2,119,580 / 8,228,230 / 32,415,530 event-body bytes. Doubling the input
nearly quadrupled retained history.

New events retain changed fields, the preceding sequence, and a canonical
SHA-256 base identity. The first event remains a full state. An individual
change uses a full snapshot if that is smaller. Nothing deletes old events,
prunes receipts, or replaces history with a checkpoint. Current readers
reconstruct and validate every full state, including mixed existing snapshots
and new delta records. Reads still have record, expanded-history and time limits;
compact disk representation does not grant unlimited reconstruction work.

The same workload now retains 60,922 / 121,022 / 241,222 event-body bytes:
doubling ratios about 1.99. The test limit is 2.5 for each doubling. The
400-message database after close/reopen is 684,032 bytes. The test also reports
the current projection and main/WAL/checkpoint reserves before close.
These are workload-specific retained-byte measurements, not total disk I/O,
peak-memory, or full-council performance claims.

Existing full history is not rewritten or reduced. Older binaries cannot read
new delta records. Do not roll an older runtime back onto this store; preserve
the package/state pair as described in the operator guide. This checkout is
not an activation or migration authorization.

The earlier unchanged-cancellation runaway has separate historical evidence.
The December 11 low-space trigger remains unattributed: its old fence has no
timestamp or measurements. This repair does not reconstruct missing evidence.
Native conversations, logs and test artifacts have separate owners and retention
rules; do not attribute their usage to Rings event bodies or purge them here.

## Recovery is not an inbox message

OpenCode commands can return HTTP 204 after queuing a synthetic reply without
making that reply visible in the transcript. `resume: true` is not a repair:
it would make diagnostics depend on execution and can violate lifecycle fences.

`src/command-outcome.ts` supplies a reusable, opt-in wrapper for **any plugin's**
commands. `outcomeEditor` replaces an editor's `add` boundary; command bodies can
return diagnostic text. It records intent and completion in native session
metadata, independently of the plugin's store and model context hooks.
Import it through `rings-of-power/commands`; the corresponding TUI wrapper is
`rings-of-power/command-view`. This does not patch all OpenCode commands or make
an unavailable native persistence service recoverable.

All Rings human commands use this channel, including the disabled-store path.
`metadata.commandOutcomes[commandName]` contains the latest ID, time, state and
bounded text for that command. `commandOutcome` also identifies the latest
update. There are at most 32 command names and 3,500 text characters per result.
Results live in native session storage and remain subject to its own retention.
No credentials or arbitrary exception details belong in diagnostic text.

States are `running`, `succeeded`, `refused`, and `unknown`. Unexpected defects
and interruption are unknown, not proof that work did not happen. A refused
command may report partial settlement explicitly; it is not a rollback claim.
The native unexpected-error response retains its diagnostic reference.

Use **Inspect command outcomes** or `/rings-command-results` in the TUI to
read saved results without replay. Server-only clients read the same metadata
through native session GET. The TUI recovery commands submit once, read the
independent result and display it. A five-second response timeout reports
unknown; it never repeats the operation. An old receipt is not a new success.
Inspection and Doctor RPC remain available without model execution.

The wrapper serializes its own metadata updates and excludes concurrent duplicate
invocations in the current process. A retained `running` result blocks the same
command after reload until the previous outcome is investigated. Other commands,
including Stop and independent inspection, remain separate. It does not provide
distributed exactly-once execution or reconcile native/external operations.

Expected refusals use the typed failure channel, not `Effect.orDie`. Resource
clear names all active workflow/root owners. New fences capture bounded first
trigger metadata; current health is shown separately. Legacy plain-text and
incomplete fences remain blocking. Healthy space does not automatically clear
Stop, settle cancellation, or authorize resume.

## Reproduction and acceptance

```sh
npm run verify
npm run test:native-recovery
```

The four baseline contracts failed before implementation: event growth,
post-context-failure result visibility, owning identities in actual clear
refusals, and first-trigger measurements. Additional tests cover mixed histories,
commit failure, base corruption, deduplication, interruption, concurrent admission,
lost responses and stale TUI receipts. Existing active/stopped/closed 10,000-tick
tests require unchanged event bytes and SQLite data version, with bounded retries.

`integration/native-recovery.py` starts only a private server and TUI, uses an
isolated profile plus a local request counter, and terminates its processes in
`finally`. It exercises native HTTP, independent RPC and real TUI keys after
context failure, owner/fork refusals, Stop/clear with an unknown dispatch, and
zero provider requests. It supports `RINGS_TEST_PACKAGE` for an installed
package and `OPENCODE_BIN` for a specific runtime; record the returned version.
SDK tests use the exact pinned 2.4.3 packages. Actual CLI/TUI validation here
uses available OpenCode 2.4.5; this does not establish a 2.4.3 CLI/TUI pass.
No paid-model acceptance, live repair, or deployment follows from these tests.
