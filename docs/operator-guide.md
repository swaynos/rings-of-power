# Operator guide

## Installation and inspection

Use OpenCode **2.4.5** for the tested native contract. Later V2 versions are not proven by the broad version check. Native permission-policy imports and hook behavior need revalidation on an upgrade.

Merge configuration; do not replace unrelated settings, permissions, models, or plugin entries. The server and terminal plugin lists must select the intended package. Verify available model IDs. Preserve the selected Ash Sol max, owner Terra high, and Wizard Sol max settings rather than copying conflicting sample values over them.

The owner-to-worker tree needs `experimental.subagent_depth: 3`. Raising a configured value of two to three increases the native depth allowance for every agent in that configuration. It does not remove native permission checks.

A checkout path is suitable for development. Rebuilding at the same ESM path and reloading configuration does not prove new module bytes were loaded. A possible release-validation procedure is to pack verified bytes into a unique immutable installed directory outside the checkout, record its content SHA, and select that path only after explicit cutover approval. The final installation and cutover procedure remains pending. Do not restart a healthy service merely to reload configuration.

Use a fresh Ash-nazg session and `/rings-doctor`. Use `/rings-council` or the TUI council view to inspect recorded progress without inference. An available tool or healthy diagnostic does not prove useful model judgment or native task completion.

## Corrections and evidence

Ordinary human input waits for original Ash-nazg to classify it. Until then, new commitments, rework, assignment acceptance, and managed native work admission are suspended. A conversation classification is not permission to resume stopped work.

Use `/rings-correct <text>` for an immediate correction without model classification. It conservatively affects all current work. A bounded typed classification can preserve explicitly unaffected outcomes, but also invalidates affected owner descendants and dependent outcomes. Old stale work is not revived.

After rework, require a real new check, not a newly labelled old result. Rework, new assignments, and explicit material-change milestones stale prior acceptance reviews. Choose a fresh artifact revision key and invite all Three again. Accept all current outcomes before requesting acceptance reviews. Run the integrated behavioral check after outcome acceptance and record fresh original evidence. Preserve failing baselines without selecting them as passing acceptance proof.

## Stop and recovery

Use native Stop or `/rings-stop`. Native Stop in a managed participant applies to its workflow, not an unrelated workflow. When Ash-nazg is idle, the TUI bridge uses the configured Stop binding and a second-press confirmation. It yields to native dialogs and active-session controls.

Stop fences new admissions before requesting interruption. A busy native interrupt can return while execution or cleanup remains active. Do not report confirmed cancellation from that receipt. Inspect outstanding native admissions, background work, observed sessions, and cancellation status.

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

Identify existing workflows and finish or stop them deliberately. The candidate supports only its current schema and invariants, with no automatic migration. Preserve unsupported legacy or development records for inspection. Do not rewrite their fields to satisfy new assertions.

Rollback means restoring the earlier package and configuration with its own state. Do not point an older release at the candidate's store. Consult `implementation-status.md` for actual acceptance and cutover evidence; this guide is not that evidence.

Late reports after closure remain separate observations, not accepted-result changes. Preserve useful traces when reporting defects. Remove sensitive objectives and evidence before sharing logs or stores. Never include credentials.


## Read-only turns and proposal replies

A stopped Ash-nazg turn and a reported outcome do not retain general execution authority. The direct native `rings_control` tool provides status and original-Ash input classification without arbitrary JavaScript. In an active workflow it also supports attributed clarification messages from read-only participants; stopped messaging remains rejected. Generic `execute`, shell, edit, and unknown or MCP side-effecting tools remain blocked until human resume or permitted rework restores authority. Classifying a correction does not authorize resume.

A disposition has a `dispositionVersion`. Its author must pass that exact number as `proposal` when acknowledging or reopening it. A delayed reply to an older proposal cannot acknowledge a newer rationale. Direct responses to an unresolved claim do not require a proposal version.
