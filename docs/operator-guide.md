# Operator guide

## Installation and inspection

The autonomous-council repair adds an explicit stopped-root upgrade and native
answer import. Follow [autonomous decisions and recovery](autonomous-council.md)
when installing it for an existing session. Installation does not authorize resume.

This checkout targets OpenCode **2.4.3** with exact package dependencies. The scoped local reliability checks cover native SDK regressions, actual Bun storage/input receipts, terminal Stop, and watcher-only replacement with unrelated work in progress. The recorded prior full native-contract version remains **2.4.5**. Doctor distinguishes those scopes; neither establishes current paid-model release acceptance. Other V2 versions are not proven by the broad version check.

Merge configuration; do not replace unrelated settings, permissions, models, or plugin entries. The server and terminal plugin lists must select the intended package. Verify available model IDs. Preserve the selected Ash Sol max, owner Terra high, and Wizard Sol max settings rather than copying conflicting sample values over them.

The owner-to-worker tree needs `experimental.subagent_depth: 3`. Raising a configured value of two to three increases the native depth allowance for every agent in that configuration. It does not remove native permission checks.

A checkout path is suitable for development. Rebuilding at the same ESM path and reloading configuration does not prove new module bytes were loaded. A possible release-validation procedure is to pack verified bytes into a unique immutable installed directory outside the checkout, record its content SHA, and select that path only after explicit cutover approval. The final installation and cutover procedure remains pending. Do not restart a healthy service merely to reload configuration.

Use a fresh Ash-nazg session and `/rings-doctor`. Use `/rings-council` or the TUI council view to inspect recorded progress without inference. An available tool or healthy diagnostic does not prove useful model judgment or native task completion.

### Synthetic-goal-only startup

If `rings.start` reports `A source human objective is required`, send the actual objective as a normal original human message in the same Ash-nazg session. Then start Rings normally. Do not reclassify harness synthetic text, match a `[Goal]` prefix, or substitute the model's interpretation as human authority. This supported manual path preserves the root/history and still requires native permission/depth admission. Automatic goal provenance is not implemented.

## Corrections and evidence

Ordinary human input waits for original Ash-nazg to classify it. Until then, new commitments, rework, assignment acceptance, and managed native work admission are suspended. A conversation classification is not permission to resume stopped work.

Use `/rings-correct <text>` for an immediate correction without model classification. It conservatively affects all current work. A bounded typed classification can preserve explicitly unaffected outcomes, but also invalidates affected owner descendants and dependent outcomes. Old stale work is not revived.

After rework, require a real new check, not a newly labelled old result. Rework, new assignments, and explicit material-change milestones stale prior acceptance reviews. Choose a fresh artifact revision key and invite all Three again. Accept all current outcomes before requesting acceptance reviews. Run the integrated behavioral check after outcome acceptance and record fresh original evidence. Preserve failing baselines without selecting them as passing acceptance proof.

## Stop and recovery

Use native Stop or `/rings-stop`. Native Stop in a managed participant applies to its workflow, not an unrelated workflow. When Ash-nazg is idle, the TUI bridge uses the configured Stop binding and a second-press confirmation. It yields to native dialogs and active-session controls.

Stop fences new admissions before requesting interruption. A busy native interrupt can return while execution or cleanup remains active. Do not report confirmed cancellation from that receipt. Inspect outstanding native admissions, background work, observed sessions, and cancellation status.

The local repair candidate records a nonresuming native Stop ordering marker and per-original-source queued/delivered/cancelled receipts. Its acknowledgment establishes ordering, not old-operation quiescence. Fresh current-scope original input may permit a stopped root's read-only status turn; classification, delivery, cancellation settlement, and resume remain separate. Conflicting receipts quarantine only that source. Reloaded historical flags do not grant status execution: provide fresh original input when proof is missing. These are candidate behaviors until the tested package is actually activated.

An unknown start must not be replayed. A missing child binding does not prove that no child started. Preserve the trace and inspect the actual native lineage and dispatch marker.

Current candidate source registers the following recovery interfaces. Final-candidate validation is still required; confirm installed help and diagnostics before use.

- `/rings-reconcile {"dispatch":"<dispatch-id>","session":"<native-session-id>","action":"attach"}`
- Use the same JSON with `"action":"terminate"` to reconcile verified termination instead.
- An abandoned admission requires a positively identified native child and a completed originating parent receipt. Both `attach` and `terminate` require the `session` field. If no matching child can be proved, the outcome remains blocked.
- `/rings-reconcile {"message":"<outbox-id>","action":"delivery"}` settles only a matching native message ID and payload receipt. Missing or conflicting evidence remains blocked.
- `/rings-resume` is separate explicit human authorization after reconciliation.
- Typed `rings.continue` can admit safe pending dispatches owned by its registered parent in an active workflow. It does not clear Stop or replay uncertain starts.

Reconciliation belongs to the original human-facing session in a stopped workflow. It checks native parent, agent ID, location, durable observation or dispatch marker, and quiescence. Attach requires the admitted dispatch marker and current objective revision. It cannot replace a persistent actor identity. It does not resume the workflow.

On explicit human resume, the engine can recreate a queued assignment only when durable event history proves that Stop cancelled its pending dispatch before any admission, binding, or native observation. It retains the original actor and parent and preserves the cancelled dispatch. A possibly admitted start is never replayed. Pending assignments that cannot meet this proof become visibly blocked.

If admission remains in flight, the previous host outcome is unverifiable, or no matching session can be proved, recovery stays blocked. Start a fresh Ash-nazg workflow when safe reconciliation is not possible. Termination does not remove a required outcome or grant permission to forget it. A status question never authorizes resume.

## Cutover and records

Identify existing workflows and finish or stop them deliberately. Schema-1 history stays readable. The optional decisions contract requires explicit stopped-root `/rings-upgrade`, not automatic migration; see [autonomous recovery](autonomous-council.md). Preserve unsupported legacy or development records for inspection. Do not rewrite their fields to satisfy new assertions.

Rollback means restoring the earlier package and configuration with its own state. Do not point an older release at the candidate's store. Consult `implementation-status.md` for actual acceptance and cutover evidence; this guide is not that evidence.

### Closed WAL stores and explicit legacy-root recovery

Some SQLite runtimes cannot read a closed WAL database until its sidecars exist. Existing-store preflight first uses an ordinary read-only connection. Only a recognized `SQLITE_CANTOPEN` failure can use the fallback: it requires a regular, single-link, sidecar-free WAL file, validates an immutable private copy, and rechecks source identity and content before writable opening. A live WAL, shared-memory file, rollback journal, changed source, unsupported contract, or unrecognized error remains blocked. The live database is never opened as immutable.

The local repair bounds fallback copies/hashes and history reads to 256 MiB, each record to 16 MiB, and fallback work to one shared 30-second deadline. A limit failure preserves the original and blocks incomplete history proofs; it is not permission to reset or replace the store. Unchanged maintenance observations do not append snapshots. Cancellation retry exhaustion is visible and requires relevant fresh native evidence or controlled recovery, not unrelated terminal traffic.

### Storage resource fences

For the storage amplification regression, event encoding, independent command
receipts and native test scope, see [storage and recovery](storage-recovery.md).
After a lost command response, use `/rings-command-results` to inspect without
replaying. This TUI path requires the terminal plugin; server-only clients can
read the native session's `metadata.commandOutcomes`.

The guarded candidate limits each store to 512 MiB and its shared budget domain to 2 GiB. It preserves at least 10 GiB of free space before admitting a protected write. Accounting includes main, WAL and other journal files, plus a full-WAL checkpoint reserve. This reserve prevents another project from spending space that SQLite can still need when it checkpoints or closes. Accounted use is intentionally higher than physical use.

Every protected mutation and lease update takes the same domain file lock. SQLite page limits, disabled cache spill, and conservative main/WAL/index reservations bound the complete transaction. Cooperating processes share the lock; it is never expired or stolen. A stale or unverified owner requires operator inspection, not an automatic retry. Unrelated processes can still consume disk space; this plugin does not reserve the filesystem against other applications.

Default stores share `~/.local/share/rings-of-power`. A custom `statePath` uses its parent as the default domain. Give custom stores the same absolute plugin option `budgetRoot` when they must share an aggregate limit and lock. Store files must be within two directory levels of that root. Inventory is bounded to 512 entries and conservatively counts domain files, excluding release packages and dependency trees. An incomplete or invalid inventory blocks managed writes; it is not interpreted as zero use.

A resource fence blocks managed model requests, admissions and side-effecting tool calls. `/rings-doctor`, `/rings-council`, and bounded reads remain available. The fence is not a durable Stop or proof that a native operation ended. Native receipts missed while blocked remain unverified. The fence is one bounded control record, not a growing error log; unrelated sessions remain outside it.

After correcting the resource condition, use human `/rings-stop` for active workflows in the affected store. That recovery path must save Stop under a healthy reservation before requesting interruption; it does not invent cancellation receipts. Then use `/rings-resource-clear`. Clearing requires healthy resources and no active workflows in that store. It neither resumes a stopped workflow nor reconciles unknown work. Use a fresh Stop ordering boundary and fresh original input for stopped status execution; explicit resume still requires reconciliation. No command deletes, truncates, rotates, vacuums, or restores stored history.

Repairing a store does not adopt legacy sessions. An operator can explicitly approve adoption of selected idle roots: preserve the complete native histories and unrelated metadata, archive the exact legacy `ringsControl` value, and start fresh current-engine coordination in those same roots. This is not legacy assignment migration. Existing child sessions remain historical and read-only. Inspect existing artifacts, terminal tool receipts, and external process state before commissioning any remaining work; an idle `succeeded` wrapper alone is not task-completion evidence.

Late reports after closure remain separate observations, not accepted-result changes. Preserve useful traces when reporting defects. Remove sensitive objectives and evidence before sharing logs or stores. Never include credentials.


## Read-only turns and proposal replies

A stopped Ash-nazg turn and a reported outcome do not retain general execution authority. The direct native `rings_control` tool provides status and original-Ash input classification without arbitrary JavaScript. In an active workflow it also supports attributed clarification messages from read-only participants; stopped messaging remains rejected. Generic `execute`, shell, edit, and unknown or MCP side-effecting tools remain blocked until human resume or permitted rework restores authority. Classifying a correction does not authorize resume.

A disposition has a `dispositionVersion`. Its author must pass that exact number as `proposal` when acknowledging or reopening it. A delayed reply to an older proposal cannot acknowledge a newer rationale. Direct responses to an unresolved claim do not require a proposal version.
