# Rings of Power

Rings of Power adds a persistent Game Master council to OpenCode V2.
The human speaks with **Ash-nazg**. The Game Master communicates with that same session.
Ash-nazg does not select reviewers or act as a second coordinator.

This is an uncommitted candidate, not a cutover announcement.
See [the validation record](docs/implementation-status.md) for current evidence and open work.

## Requirements

- **OpenCode 2.4.5 is the tested native contract.** The version check admits later stable V2 releases, but that does not verify their behavior or internal permission-policy import compatibility.
- Node 24 or later for build tools. The upstream OpenTUI dependency declares Node >=26.4; the Node 24 runner reports an engine warning.
- An explicit available model for each internal role.
- Native subagent depth three for Ash-nazg → Game Master → owner → worker. A direct Game Master worker needs only two child levels.

Increasing `experimental.subagent_depth` from two to three affects **all agents in that configuration**, not only Rings. Native permissions still apply. Do not flatten the tree to evade a limit.

## Development setup and release installation

1. Run `npm install` and `npm run build` in a development checkout.
2. Merge `examples/opencode.jsonc` into the OpenCode configuration. Replace only its placeholder plugin path.
3. Include the same plugin path in the existing `plugins` list in `~/.config/opencode/cli.json` when using the terminal extension. Preserve other entries.
4. Verify role models and permission rules. Do not replace unrelated settings.
5. Use a fresh Ash-nazg session and run `/rings-doctor`.

The examples are starting points, not the selected live configuration. Preserve the selected cutover models: Ash-nazg `openai/gpt-6.1-sol#max`, owner `openai/gpt-6.1-terra#high`, and Wizard `openai/gpt-6.1-sol#max`. Some example values differ. These selections do not mean cutover has occurred.

Configuration reloads do not prove that rebuilt files at the same path have a fresh ESM module graph. A release-validation option is to pack verified bytes, install them in a unique immutable directory outside the checkout, and record its content SHA before selecting that path in server and CLI configuration. This option is not a completed or selected cutover procedure. Do not restart a healthy service merely to change configuration. See [the operator guide](docs/operator-guide.md).

## Roles

| Role | Responsibility |
|---|---|
| Ash-nazg | Receive the objective, advocate approaches, and report evidence and disagreements. |
| Game Master | Coordinate participants, outcomes, dependencies, evidence, and disputes. |
| Nenya | Protect essential value and simplicity. |
| Vilya | Examine reasoning, assumptions, and failure modes. |
| Narya | Protect cohesion, boundaries, and comprehensibility. |
| The Seven: owners | Delegate, integrate, and verify an outcome. |
| The Nine: workers | Perform bounded assignments. |
| Wizards | Investigate concrete unresolved disputes independently. |

Only Ash-nazg is a human-selectable Rings agent. The Game Master and Three retain one identity each per workflow. Further review prompts queue behind an outstanding native creation; they do not create a second reviewer. Use a direct worker for a bounded task. Add an owner when several assignments need integration.

## Process and evidence

The Game Master creates plan, material-change, and integrated-acceptance opportunities for **all Three**. Current plan opportunities must exist before other milestones or work dispatch. Acceptance reviews start only after all current outcomes are accepted. Participation is advisory, not a unanimity or approval gate.

`unavailable` means notification was not admitted or could not be confirmed under the bounded notification policy. `missing` means notification was admitted but no response arrived before its response deadline. Neither means agreement. Bounded unavailable participation can permit process closure, but the real-model release gates require actual responses from all Three. Response windows start on verified native admission. Every concern needs an explicit, reasoned disposition and a bounded author response opportunity.

Accept assignments with current passing evidence. After explicit rework, rerun the affected check: an earlier observation or retained clone is not fresh proof. Rework, a new assignment, or a material-change milestone invalidates prior acceptance reviews. Use a fresh artifact revision key and new Three acceptance opportunities.

After assignment acceptance and the last rework, perform a fresh integrated behavioral check. Record an **original observation**, not a carried record, after the latest assignment mutation. Use the same exact artifact revision key for its evidence identity, acceptance reviews, and final acceptance. Keep baseline failures, but do not select them as passing acceptance evidence.

A bounded human correction can retain an explicitly unaffected outcome. Derived evidence links to the unchanged original observation through `retainedFrom` and records human applicability to that assignment. It is not a new experiment and cannot replace fresh final integrated evidence. Owner descendants and dependent outcomes are invalidated together. Historical stale work stays historical.

Closed acceptance is immutable. Late assignment reports are stored separately in `lateReports`; they do not downgrade accepted results or resume work.

## Human control

- `/rings-council`: inspect the council without a model call. The TUI also offers **Inspect Rings council**.
- `/rings-doctor`: inspect configuration and lifecycle diagnostics, not model correctness.
- `/rings-stop`: fence new commitments and request native interruption.
- `/rings-correct <text>`: apply an immediate material correction; all current work is conservatively affected.
- `/rings-resume`: explicitly authorize resume only after reconciliation.

Current candidate source also registers human-only `/rings-reconcile` and typed `rings.continue`. Their recovery procedure and validation limits are in [the operator guide](docs/operator-guide.md); final-candidate validation is still required.

Ordinary original human input awaits classification by the original Ash-nazg. Pending classification blocks new commitments, assignment acceptance, rework, and managed native work admission. A status question does not authorize resume. Internal text is never human authorization.

## Storage, permissions, and recovery

SQLite commits the projection, ordered event, operation ID, and outbound messages together. The default store is `~/.local/share/rings-of-power/<project-key>/council.sqlite`. The `statePath` option selects a dedicated absolute path. The store can contain sensitive objectives and evidence. Do not put credentials in it or publish it.

Declared write paths prevent conflicting declared work, including on rework. Darwin/Windows comparisons conservatively fold case and normalize Unicode; Linux comparisons retain exact spelling. Symlink and other filesystem aliases are outside this lexical guarantee. Declarations do not sandbox tools. Child role profiles remain effective. Explicit ancestor **session** restrictions cap delegation; ancestor role **profiles** remain local to those roles. Native depth and access checks still apply.

Outbound messages have stable native IDs and immutable hashed payloads. Same-host duplicate and lost-receipt tests support deduplication on tested OpenCode 2.4.5. Restart and compaction deduplication remain separate, pending claims. Native execution is not an exactly-once external transaction.

An unknown native start remains uncertain, including across Stop. Discovered sessions are recorded for reconciliation. No automatic replay follows from a missing binding or unknown outcome. A busy interrupt can return before native work is idle; its return is not cancellation confirmation.

## Current schema only

Release 1.0.0 uses schema 1 only. There is no legacy adapter, dual write, or automatic migration. Old development shapes without required invariants are unsupported even if labelled schema 1. Preserve their history and start fresh; do not patch stored fields to make them pass.

Finish or stop old workflows deliberately before an approved cutover. Rollback restores the earlier release and configuration with its own state. It does not enable an old execution mode in this engine.

## Validation

```sh
npm run verify
npm run test:shared-smoke
npm run test:native-stop
```

These commands run different checks; listing them is not a claim that the final candidate passed them. Scripted actors test native process behavior, not real-model judgment. Model evaluations require separate authorization and scratch projects. See [scenarios](docs/scenarios.md), [limitations](docs/limitations.md), and [dependency findings](docs/dependency-review.md).
