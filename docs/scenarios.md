# Validation procedure

Run the deterministic suite before model evaluations.
Use scripted actors and controlled event sequences for process tests.
Inject storage failures before commit. Verify rollback of events, projection, and outbound messages.
Test duplicates, concurrent store handles, missing reviews, late results, corrections, and Stop.
Check invariants after generated event sequences.

Run native SDK tests with an isolated database and simulated provider.
Verify same-session communication, direct dispatch, native denial, approval, depth, real file changes, and shell results.
Run installed-package and isolated-service checks.
Run the PTY suite for native terminal behavior.

Run paid evaluations only in scratch projects with configured provider access.
Use repeated tasks and held-back variants.
Include excessive complexity, false assumptions, inconsistent boundaries, experimental disputes, straightforward work, and human corrections.
Use source evidence and behavioral rubrics. Keywords alone do not prove useful judgment.

Compare matched tasks against the pre-cutover release in an isolated baseline checkout.
The baseline is an evaluation artifact, not a supported runtime mode.
Measure correctness, useful concerns, unsupported objections, human intervention, repeated work, turns, tokens, elapsed time, and model distribution.
Do not optimize for more Sol or Wizard turns.
Set quantitative acceptance limits before the final comparison.
Preserve failed runs. A rerun does not erase an earlier failure.


## Source-level safety gates

Passing scenario tests do not establish cancellation or recovery safety. Add explicit regressions for closed-state immutability, current owner-chain authority, delegated write containment, overlapping rework, dependency-closed correction retention, retained-evidence applicability, original plan participation, and pending human input. Keep uncertainty until explicit reconciliation. Record every observed native child before acting on it.

Use deferred native admissions to test Stop, correction, delivery, late progress, and interruption failure at their await boundaries. Check invariants after bounded exhaustive interleavings as well as generated state sequences. Use real native SDK tests to establish API facts: stable admission-ID deduplication, stricter parent and child permissions, actual approval/rejection, depth exhaustion, progress ordering, per-step hooks, steering, idle interruption, and execution-start events.

The final candidate protocol is recorded before its paid trials in `.artifacts/evaluation/final-candidate-protocol.json`. It retains the original numerical limits. Bind every trial to its copied runtime manifest. Preserve fixture hashes and native family state at observation. A closed projection does not by itself prove the native family settled.

Validate saved evidence without another model call:

```sh
python3 integration/validate-evaluation.py <trial-directory> [<trial-directory> ...]
```

For final-candidate validation, also pass `--candidate-manifest <runtime-manifest.json>`. The validator returns failure for missing or failed gates, including a bounded native-family timeout even when a workflow record says closed. It does not replace independent quality judgment or source review. Earlier passing trials are not evidence that later runtime changes passed.
