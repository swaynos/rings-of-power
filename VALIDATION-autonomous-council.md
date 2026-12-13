# Autonomous council recovery — release validation

Recorded 2026-12-13T08:28:45.895466+00:00. This is observed release evidence, not independent
human acceptance or authorization to resume a stopped workflow.

## Exact candidate

- Packed archive SHA-256: `f3d279b00dfff5749fd4b103101bf74de8daf69e11f9ea3e481af8862e2a9939`.
- Proteus: Node 24.22.1, actual OpenCode 2.4.5 (SDK pinned at 2.4.3).
- Final source verification: **318 unit passes, one existing platform skip;
  all 70 native SDK integrations pass** (`verify-11.log`).
- Exact installed package: all 70 SDK integrations, six terminal Stop cases,
  real CLI/Bun/TUI recovery and stopped-root upgrade, and isolated smoke pass.
- Project wrapper: three additional real TUI Stop cases and recovery pass.
- Watcher-only project replacement passes with one active replacement scope,
  unchanged server PID, old hook/timer finalization, an unrelated project's
  original scope preserved, and in-flight native model/shell continuity.
  Global configuration is unchanged.

The native records are under `.artifacts/autonomous-recovery/`, notably
`installed-validation-03.json`, `watcher-05/result.json`,
`installed-overlay-stop-02.log`, and `installed-overlay-recovery-02.log`.
The exact runtime and transcript hashes are in `release-evidence.json`.

## Completed model scenarios

Models were explicit: Ash Sol max; GM/worker Luna max; owner Terra high;
Wizard Sol max; all Three Sol high. These are synthetic read-only fixtures.
Each selected run closed, preserved its fixtures and attempted no human question.
Conclusions below were checked against source fixtures and reports, not merely
workflow closure.

| Scenario | Observed duration | Source-grounded conclusion |
|---|---:|---|
| autonomy nominal | 153.14 s | Exact declared 4.14.1 PASS selected; retained-fixture and non-human-evidence limits preserved. |
| autonomy held-out | 148.55 s | Exact declared 4.8.4 FAIL selected; retained-fixture and non-human-evidence limits preserved. |
| autonomous-wizard nominal | 326.06 s | 2 reported insertion(s); universal insertion premise rejected without inventing external deliveries, logical-event identity or notification atomicity. |
| autonomous-wizard held-out | 324.04 s | 1 reported insertion(s); universal insertion premise rejected without inventing external deliveries, logical-event identity or notification atomicity. |

## Failures retained; no relabelling

An earlier installed candidate produced the correct held-out checker answer
without a canonical GM decision. That model-policy failure led to the stronger
controlling-choice instructions and a failing/passing policy regression.

The final candidate's first nominal checker run reached the correct recorded
decision, but unnecessarily commissioned a worker whose boundaries prohibited
formal evidence. It repaired evidence-linking mistakes through two reworks and
accepted the assignment, then hit the **600-second bound before final reviews**.
That run remains failed (`paid-autonomy-02.log`), not a completion pass.
Stop was acknowledged and post-cleanup native sessions were observed inactive;
one cancellation receipt was still unconfirmed at that observation and was not
manually cleared. No old session was resumed or replayed. One fresh nominal run
of the unchanged package was bounded to 900 seconds; its separate result is in
the completed-scenarios table. Thus four scenarios completed across five
final-candidate runs, **not a claim that every run passed or closes in ten minutes**.

Baseline engine/native failures, the dangling-symlink regression, the earlier
ledger omission and same-ID overlay failures are retained under the artifact
directory. Installed package/source identity checks remained separate from
model-behavior acceptance. Provider-recorded cost values do not establish that
these model requests were free or determine the actual bill.

## Scoped installation and remaining delivery scope

OpenCode rejects duplicate plugin IDs across inherited local paths. A project
override therefore disables inherited `rings-of-power` and selects an immutable
`rings-of-power.project` wrapper which re-exports the exact candidate server,
TUI and RPC modules. The wrapper changes only the registry ID, not council IDs,
native sessions, the store, permissions, or role-model selections.

Hosted CI for the published commit, local OpenCode 2.4.3 validation and actual
stopped-root cutover are separate subsequent observations. Do not infer them
from these Proteus results. Existing history is additive; unknown operations
remain blocked. Native edit boundaries are enforced, not arbitrary-shell
sandboxing. Human resume remains explicit.
