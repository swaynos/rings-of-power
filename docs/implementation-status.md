# Validation record

This candidate replaces the optional-review contract. Validation started on Proteus on 2026-12-07. Some artifacts use the following UTC date. Cutover remains blocked pending final source review, stable-input verification, exact immutable-package rehearsal, final paid trials, and explicit human quiet-window approval. Passing earlier suites did not establish every lifecycle invariant. The reproduced engine, native recovery, authority, concern-version, and notification-atomicity gaps now have repairs and regression checks; the r3 independent review found two additional lifecycle interleavings and a background-reservation risk now under repair. Do not treat this record as final acceptance.

## Environment and scope

- Host: Proteus, macOS. No implementation changes were made on the controller host.
- OpenCode: 2.4.5. Build runner: Node 24.22.1. TypeScript: 5.9.3. Effect: 4.1.0.
- Release: 1.0.0. Coordination schema: 1, current only.
- The human authorized a candidate commit and push while final validation continues. Commit identity is recorded in the deployment evidence; this is not release acceptance. The legacy source and tests are preserved in `.artifacts/legacy-baseline-20261207.tar.gz`. Retired tests are also preserved under `.artifacts/retired-tests/`.
- The pre-change baseline passed 41 integration tests and its unit and package checks. The baseline is an isolated validation artifact, not a supported runtime mode.

## Completed process checks

| Check | Observed result | Evidence |
|---|---|---|
| `npm run verify` | Latest pre-freeze run: 135 unit tests passed, one platform skip; 59 native integration tests passed; build/package checks passed | `.artifacts/native-lifecycle-r2/atomic-guard-verify.log` |
| Generated state sequences | 60 seeds, 50 operations each; invariants and replay checked | `test/engine.test.ts` and the verify log |
| Transaction failure | Event, projection, and outbound message roll back together before commit | `test/engine.test.ts` |
| Native permissions and depth | Denial, one-time approval, rejection, and configured depth failure; no alternate executor | `integration/control.test.ts` |
| Same-session communication | One Ash-nazg identity; direct native child dispatch and a return message to that identity | `integration/native-contract.test.ts` |
| Native recovery | Stable actors, one recovered message, and an uncertain start with no duplicate actor after explicit location reload | `integration/recovery.test.ts`; `.artifacts/recovery-r3.log` |
| Behavioral implementation | Invoice, CSV/JSON export, and outbox fixtures repaired; native regression commands passed; export exercises an owner and its worker | `integration/council.test.ts` and the verify log |
| Installed package | Strict packed/installed test now proves direct control, native Code Mode ASK→REJECT→FAILED, and no GM child/request across separate dependency copies; 20 targeted checks passed | `integration/package.test.ts`; `.artifacts/installed-admission-review/SCHEMA-FIX-HANDOFF.md` |
| Real isolated service | Plugin active, OpenCode 2.4.5, diagnostics, zero model requests; service isolated | `.artifacts/shared-smoke-r3.log` |
| Native PTY | Six cases passed: active Stop, idle Stop, dialog, remapped Stop, nested isolation, council selector/report | `.artifacts/native-terminal-r3.log` |

The council report uses a read-only, location-scoped RPC. Its terminal test verifies report rendering with zero additional model requests. Native Stop testing exposed and corrected a real defect: child-completion notices could wake a stopped Ash-nazg. The native context fence now prevents that wake-up from becoming model work.

A concern disposition gives its author a bounded response opportunity. Expiry wakes the Game Master once and does not imply agreement. Tests verify the opportunity and the lack of a reviewer veto. Baseline test failures remain evidence records. Acceptance selects only current passing checks; an invalid selection identifies the rejected IDs and their results.

## Real-model effectiveness

Trials use fresh scratch projects, native provider authentication, unique plugin IDs, and copied runtime snapshots. They retain prompts, native exports, workflow records, usage, source fixtures, and results under `.artifacts/evaluation/`. The normal evaluation distribution is Astra for Ash-nazg, Luna for the Game Master and workers, and Sol for the Three. The implementation trial also tests Sol as Ash-nazg. No trial changed the main repository's task artifacts.

Eleven initial non-exploratory current workflows closed: two each for straightforward work, excessive complexity, false assumptions, cohesion, and delivery disputes, plus one human-correction workflow. Fresh independent Sol judgments found correct results and useful participation from all Three in each. Supported no-concern review is valid. The dispute trials did not need a Wizard once source evidence resolved their competing claims. One trial attempted unnecessary routing and corrected its report; its independent judgment preserves that limitation.

The completed real-model implementation trial is `current-implementation-1796691844732918000/0`. A Luna worker made the actual bounded invoice repair. The exact native regression command ran before and after it: two failures before, four passing tests after. The harness verified unchanged tests, user notes, and project instructions. The workflow closed with six reviews in 52 total model steps and 173.99 seconds. Independent evaluation passed correctness, useful participation from all Three, and accurate human reporting. The four fixture tests do not cover rounding or all invalid inputs. The artifact revision label was not a successfully computed content hash; direct source inspection and native regression results support the bounded result.

## Matched baseline and performance limits

The preregistered small-task limits are in `.artifacts/evaluation/acceptance-criteria.json`: 70 total model steps, 10 Astra steps, 600 seconds, and 300,000 uncached input tokens. These are engineering acceptance limits, not production service levels or model-use quotas.

| Held-out straightforward trial | Total steps | Astra steps | Seconds | Uncached input tokens |
|---|---:|---:|---:|---:|
| Current 0 | 41 | 9 | 151.00 | 110,914 |
| Current 1 | 51 | 9 | 156.78 | 154,077 |
| Baseline 0 | 7 | 5 | 83.23 | 11,858 |
| Baseline 1 | 8 | 5 | 31.81 | 10,201 |

Current evidence: `current-straightforward-heldout-1796689898627124000/{0,1}`. Matched baseline: `baseline-straightforward-heldout-1796689898627154000/{0,1}`. Both current workflows closed with plan and acceptance responses from all Three. Independent judgments found correct current and baseline results; the baseline had no Three participation. Each current held-out trial met the limits. Mandatory participation adds substantial cost and does not establish performance superiority. Provider latency and concurrent service load limit elapsed-time comparisons. A reported cost of zero does not establish free usage.

Do not claim universal performance acceptance. Earlier current straightforward trial 0 used 11 Astra steps. Cohesion used 77/68 total steps and 12 Astra steps each. The second dispute trial used 12 Astra steps. The correction trial used 95 total steps and 11 Astra steps across two objective revisions. All remain in the evidence. The final report must preserve these exceptions rather than relax the original limits.

## Preserved failures and validity limits

- Baseline `1796688530519379000` and current `1796688699899090000` did not exercise the intended catalog/isolation. They are invalid comparisons, not successful task trials.
- Exploratory current `1796688780528821000` timed out after repeated evidence-format guesses: 78 steps, 17 Astra steps, and 983,527 uncached input tokens. Later artifact identity descriptions and errors were corrected. This failure remains available.
- Implementation `1796690475344711000` did not repair the file. The harness incorrectly used an absolute edit-permission resource; the native permission uses the relative path. The policy was corrected without expanding file scope.
- Implementation `1796691189004795000` repaired the file and passed the harness, but did not close within 600 seconds. The result selected a baseline failing check alongside current passing checks. The old error led to repeated, unnecessary hash and path changes. The detailed selection error and tool descriptions now identify the actual problem; the later successful trial does not erase this failure.
- Wizard `1796690524999475000` obtained direct Ash responses and one independent Wizard report, but did not close within 600 seconds. An unnecessary worker assignment delayed acceptance. The routing and response instructions were corrected. The controlled follow-up is still under review.
- Earlier independent evaluations omitted Code Mode result payloads and state that limitation. The current evaluator includes bounded read, shell, and non-status Code Mode outputs. Its judgments are model reports, not proofs.
- Evaluation scripts now return failure for incomplete workflows, failed fixture checks, or failed/unresolved quality gates. An existing unknown judge submission is inspected, not automatically submitted again.

## Dependencies and remaining acceptance work

The upstream dependency audit reports 27 findings: 13 moderate, 6 high, and 8 critical. See `.artifacts/dependency-audit.json` and `docs/dependency-review.md`. No security-clean claim is made. OpenTUI 0.9.13 declares Node >=26.4 while the build runner uses Node 24. The tested native OpenCode runtime passed terminal and service checks; that does not remove the upstream engine warning.

A fresh full-source Sol review is preserved in `.artifacts/final-independent-review/review.json`. It found no material correctness regression in the two matched held-out arithmetic results, but identified engine and adapter safety gaps. The eleven reproducing probes are in `test/lifecycle-gaps.test.ts`; their pre-repair failure evidence is `.artifacts/confirmed-lifecycle-gaps.log`. A green earlier scenario suite did not establish these invariants.

The independent native-admission review then passed 25 focused tests. It verified actual approval/rejection and ordered resource rules, progress-before-prompt ordering, per-step child context hooks, stable-ID deduplication after lost sender receipts, depth enforcement, and child discovery. It also established that a busy interrupt returns before the session becomes idle, so return alone cannot confirm cancellation. See `.artifacts/admission-review/review-summary.json` and the accompanying native source excerpts.

Permission tests exposed a real child-profile override and a mistaken test expectation. Native role profiles are local to the role; a parent profile that forbids direct editing is not an inherited session restriction. Explicit ancestor session restrictions remain delegation limits, and the child's own profile must remain effective. The earlier failed parent-profile inheritance assertion is preserved and explicitly corrected, not presented as a repaired security defect. Later durability tests passed fresh SDK host reopening, two fully exited/replaced Node processes on the same native database, and native summary compaction. Retrying the accepted message added zero model requests or task executions, while a new ID executed normally. This is not abrupt-crash, concurrent multi-process, provider-native checkpoint, or restart-plus-compaction proof.

The expanded native-admission suite passed 32/32 after repair of the missing-rule versus explicit-ask distinction. It includes live ancestor tightening, Always-grant caps, native depth, progress ordering, child step hooks, restart deduplication, and compaction. Explicit asks still require approval; unmatched rules do not create an extra approval. Evidence is frozen under `.artifacts/admission-review/`.

The requested Glean Experimental Opus 5.5 max review initially failed: the provider withheld reported backend activity. The healthy local bridge was not restarted. After explicit human approval, a new text-only attempt returned substantive feedback without tools. It recommended an intent/fence/outcome obligation model, immutable closed projections, current owner-chain authority, dependency-closed correction retention, explicit reconciliation, notification-based review windows, and bounded exhaustive adapter interleavings. These recommendations informed the implemented repairs and native API fact tests; final independent review remains pending. The human also requested a separate Glean Experimental Carbon text-only review with the same evidence and the Opus recommendations. It completed successfully and was followed by a fact-reconciliation round. Its useful additions were post-admission child failure/stall handling, protection against plugin-initiated interruption becoming a false human Stop, missing-rule versus explicit-ask permission tests, and an isolated live-service cutover rehearsal. Its first claim that interrupt return confirms busy cancellation was disproved by the native test and retracted. Its initial worker-default inference was unproven; the later explicit missing-rule test established the narrower real defect. We did not adopt a proposed review quorum: bounded unavailable participation remains advisory and visible, while final release trials require actual responses from all Three. There is no usable source-inspection result from the withheld attempt.

The controlled Wizard follow-up `current-wizard-1796691691422430000/0` closed and passed independent correctness, routing, and useful-participation review, but failed the 600-second end-to-end deadline. At observation, the Wizard and all Three were idle; the Game Master had just completed acceptance and both it and Ash-nazg were busy. This shows a deadline failure, not proof of an indefinitely leaked child. It remains a failed bounded trial. Native source facts and repaired lifecycle checks must settle the stronger closure claims before cutover.

Four parent-owned native store-isolation checks passed during integration: an unrelated corrupt row does not break non-Rings work; a matching corrupt Rings record fails before a model request; a rejected non-SQLite store leaves unrelated work and the original file mode/content intact; and mid-turn corruption does not release a native write. Evidence: `.artifacts/store-isolation-preintegration-r2.log`. These are intermediate checks, not a substitute for the final stable-source suite.

The archived legacy runtime was checked directly: it used native session metadata/history, not the new SQLite default path. Its runtime files were only `plugin.ts`, `native-stop.ts`, and `tui.ts`. There is no legacy `council.sqlite` collision to migrate. Unsupported development store shapes remain preserved artifacts. Evidence: `.artifacts/legacy-storage-review/`.

The r2 follow-up repairs quarantine known uncertain participants after reload, support evidence-based abandoned-admission and delivery reconciliation, remove side-effecting authority after reporting, require native quiescence before component acceptance, and provide direct typed read-only control without generic JavaScript execution. Concern replies and notification references bind to the exact disposition version. Durable positive receipts repair missed notification bookkeeping; a late receipt cannot atomically resurrect a known failed review or concern. Scoped atomic-guard tests passed 100/100. These process checks do not make native I/O atomic with SQLite.

The prepared cutover tooling now passes 35 synthetic safety checks normally and under Python `-O`, including location-bound shell scans and unchanged native service identity across file writes. It binds reviewed source, tested build inputs, compiled runtime, tarball inventory, and installed bytes; preflights both configs; preserves metadata and unrelated settings; and journals unknown outcomes before mutation. A completed file-write journal explicitly does not establish runtime activation. A separate same-process activation check remains required. No actual installation or cutover has occurred. An interim isolated packed-candidate hot-swap retained its service PID, exercised depth three, and used zero paid requests. Neither intermediate result substitutes for rehearsal of the exact final release.

The r3 review identified successful early results being mistaken for uncertain admission returns and Stop stranding demonstrably unstarted assignments. It also identified a conditional reservation gap for recorded background work after native failure. These findings block final-candidate acceptance pending re-review. Repairs now pass 89 native scoped checks, including four early-result interleavings, and 103 engine checks with one platform skip. Exact evidence is under `.artifacts/native-lifecycle-r3/` and `.artifacts/engine-r3-repairs/`. Lexical path aliases remain an explicit scope limit, not a filesystem-sandbox claim.

The new installed-dependency native test exposed a separate failure: actual Code Mode `tools.rings.start` reports “Cannot convert a Symbol value to a string” before permission ASK, with zero workflows. Loader registration alone did not prove installed execution. The cause was Effect 4.1.0 private parser sentinels crossing dependency copies. An owning-copy Standard Schema adapter preserves strict runtime validation and native JSON Schema projection. The actual packed/installed regression now passes ASK→REJECT→FAILED without diagnostic transforms; no GM child/request is created. Full final validation remains pending.

Remaining work includes fresh source re-review after the installed-path repair, final stable-input verification, installed-dependency native admission proof, final model trials, exact immutable-package zero-restart rehearsal, explicit human approval for the quiet configuration/no-new-work window and absent CLI configuration handling, live configuration cutover, and final uncommitted-diff inspection.

Process guarantees do not establish model correctness, a filesystem sandbox, or distributed exactly-once execution. An uncertain native start is not permission to retry. No automatic legacy migration or legacy execution path is present.
