# Validation record

This candidate replaces the optional-review contract. Validation started on Proteus on 2026-12-07. Some artifacts use the following UTC date. The ported 2.4.3-targeted repairs have passed independent source review, stable-input verification, exact installed-package terminal/service checks, and an immutable-package hot-swap rehearsal. The final `c4117f2c…` paid series completed with three passing scenarios and a failed Wizard scenario. Release acceptance and live cutover remain blocked. Earlier local repairs and the three explicitly approved root recoveries occurred, but the latest immutable candidate has not been activated. Passing process checks alone do not establish final model acceptance.

## Environment and scope

- Initial implementation: Proteus, macOS. The later 2.4.3 retarget and SQLite repair were developed locally and ported back to Proteus with byte-identity checks.
- Native services: Proteus 2.4.5; local 2.4.3. Pinned OpenCode development/peer packages: 2.4.3. Proteus build runner: Node 24.22.1. TypeScript: 5.9.3. Effect: 4.1.0.
- Release: 1.0.0. Coordination schema: 1, current only.
- The human authorized a candidate commit and push while final validation continues. Commit identity is recorded in the deployment evidence; this is not release acceptance. The legacy source and tests are preserved in `.artifacts/legacy-baseline-20261207.tar.gz`. Retired tests are also preserved under `.artifacts/retired-tests/`.
- The pre-change baseline passed 41 integration tests and its unit and package checks. The baseline is an isolated validation artifact, not a supported runtime mode.

## Completed process checks

| Check | Observed result | Evidence |
|---|---|---|
| `npm run verify` | Coordination-clarified candidate: 238 unit tests passed, one platform skip; 61 native integration tests passed; stable source/build inputs and build/package checks passed | `.artifacts/final-verification-coordination-r1/manifest.json` |
| Generated state sequences | 60 seeds, 50 operations each; invariants and replay checked | `test/engine.test.ts` and the verify log |
| Transaction failure | Event, projection, and outbound message roll back together before commit | `test/engine.test.ts` |
| Native permissions and depth | Denial, one-time approval, rejection, and configured depth failure; no alternate executor | `integration/control.test.ts` |
| Same-session communication | One Ash-nazg identity; direct native child dispatch and a return message to that identity | `integration/native-contract.test.ts` |
| Native recovery | Stable actors, one recovered message, and an uncertain start with no duplicate actor after explicit location reload | `integration/recovery.test.ts`; `.artifacts/recovery-r3.log` |
| Behavioral implementation | Invoice, CSV/JSON export, and outbox fixtures repaired; native regression commands passed; export exercises an owner and its worker | `integration/council.test.ts` and the verify log |
| Installed package | Strict packed/installed test now proves direct control, native Code Mode ASK→REJECT→FAILED, and no GM child/request across separate dependency copies; 20 targeted checks passed | `integration/package.test.ts`; `.artifacts/installed-admission-review/SCHEMA-FIX-HANDOFF.md` |
| Real isolated service | Exact installed package active, OpenCode 2.4.5, diagnostics, zero model requests; service isolated | `.artifacts/final-installed-native-coordination/service.json` |
| Native PTY | Exact installed package passed six cases: active Stop, idle Stop, dialog, remapped Stop, nested isolation, council selector/report | `.artifacts/final-installed-native-coordination/terminal.json` |
| Immutable hot swap | Same PID/endpoint, old scope finalized, one active scope, native depth/model changes exercised, unrelated configuration preserved; scripted requests only | `.artifacts/cutover-rehearsal/final-coordination/result.json` |
| Independent repaired-source review | All 12 production hashes matched before/after and verification; 118 independent targeted checks passed; unchanged executable plugin logic and authority confirmed | `.artifacts/final-coordination-review/review.json` |

The latest installed candidate tarball is SHA-256 `c4117f2ca001ee0457382a1e10ddea8c68b2a7fe14456557ca2b7ffe60cdc7ed`. Its installed bytes and dependency inventory bind to the reviewed source and stable verification manifest. Its own exact-package native checks and isolated hot-swap rehearsal passed; these do not establish fresh performance acceptance or live activation. Earlier trial packages `69a4c174ef3dbbbdff29f68b44d247330e92d615cd56c4ec135f089a2d009fe0`, `9bc29f4f0d166c6a0427c7bf7a477252a52717ae7b9ee286bcda392878a9e3c9` and `044d18fc64b43e5a5a16caab7ee769ea7390a9e3e8c7808b92a378e0e219f223` remain preserved. Later validation prose is maintained in the checkout, not retroactively inserted into these immutable packages.

The first ported full run passed 188 unit checks and 58/59 integration checks. The dispute test compared replay with a projection captured before asynchronous file checks; only sequence differed after legitimate scheduler bookkeeping. The repaired test retains strict full-state equality but captures the current projection in the same synchronous turn as replay. The complete r2 run passed. The original failed run remains `.artifacts/final-verification-ported-243-r1/`.

## Local SQLite repair and approved recovery

The local service exposed a closed-WAL read-only reopen failure that the Node runner did not reproduce. The guarded immutable-private-copy preflight repair passed 13 targeted checks and a cold-store check in the actual OpenCode 2.4.3 service. The cold fixture reproduced the original SQLite error before the plugin successfully opened it, with no model calls.

After explicit human approval, the three original roots retained their IDs, histories, models, permissions and locations. Their exact legacy coordination metadata was archived, and each received fresh current-engine coordination rather than migrated assignments. An independent audit found all 41 legacy children unchanged and historical/read-only. All three roots acquired confirmed Game Masters and all Three reviewers. These admissions and subsequent recovery work are not claims that the three projects are complete. OpenCode remained PID 20591, version 2.4.3, without a restart.

The local attempt to install a separate immutable prefix timed out before any configuration replacement. Its partial prefix and unknown installation record were preserved; it was not replayed. The repaired checkout remained the selected local runtime and passed the live cold-store check. The separate Proteus immutable installation succeeded. Local recovery evidence resides under `~/.local/state/opencode/recovery-backups/rings-cutover-20261208T032602Z/` and `rings-store-repair-20261208T034453Z/`.

The council report uses a read-only, location-scoped RPC. Its terminal test verifies report rendering with zero additional model requests. Native Stop testing exposed and corrected a real defect: child-completion notices could wake a stopped Ash-nazg. The native context fence now prevents that wake-up from becoming model work.

A concern disposition gives its author a bounded response opportunity. Expiry wakes the Game Master once and does not imply agreement. Tests verify the opportunity and the lack of a reviewer veto. Baseline test failures remain evidence records. Acceptance selects only current passing checks; an invalid selection identifies the rejected IDs and their results.

## Real-model effectiveness

The `69a4c174…` installed-package series is preserved under `.artifacts/evaluation/final-ported-243/`. Its straightforward held-out trial closed correctly in 46 steps, 10 Astra steps and 144.92 seconds; implementation closed correctly in 50 steps and 261.80 seconds. Both passed independent quality judgments but failed the saved cancellation-confirmation gate. The correction trial failed closure and participation, with 94 steps and 16 Astra steps in 468.78 seconds; these exceed the original step limits. Its current objective retained conflicting pre-correction acceptance text, and participants mistook artifact read-only constraints for runtime coordination restrictions. The Wizard trial failed with 86 steps, 17 Astra steps and 601.28 seconds: all five investigation requests supplied descriptive prose instead of the required exact concern ID, and the generic error misdirected recovery. These remain failed acceptance trials and prompted the repairs below; limits are unchanged and the evidence is not overwritten.

Those repairs were implemented and independently reviewed. Closed-workflow cancellation can use a bounded positive native idle join when historical busy timestamps remain stale; timeout, a newer execution, or outstanding admission obligations still block confirmation. Corrected objectives preserve prior history without carrying contradictory acceptance criteria forward. Role instructions separate artifact read-only scope from native turn fences and explicitly retain human tool restrictions. Wizard input feedback distinguishes a wrong exact concern ID from missing response or resolved-state eligibility. The resulting four-scenario `9bc29f4f…` series is preserved under `.artifacts/evaluation/final-acceptance-repairs-r1/`, with its outcomes below.

The completed `9bc29f4f…` series confirms the cancellation and Wizard corrections. Arithmetic used 44 steps, 8 Astra steps and 140.44 seconds; implementation used 55 steps and 207.13 seconds. Their positive judge reports were falsely rejected because the judge represented booleans/enums with explanatory objects. Strict shared normalization now interprets only unambiguous values, retains explanations, rejects false/unknown/conflicting forms, and preserves all 70 fingerprinted original evidence files. Separate revalidation reports pass those two trials without rewriting their original false aggregate or raw judgments.

That series still genuinely failed acceptance: Wizard closed correctly with one fresh investigator, useful Three participation and an accurate human report, but used 11 Astra steps against the limit of 10 (69 total, 323.56 seconds). Correction reached the right alpha-only result with accepted current evidence and reviews but failed closure at 129 steps, 13 Astra steps and 601.42 seconds. The engine had created a new current-revision correction notice for a worker it simultaneously made stale; delivery correctly stayed fenced and the pending notice correctly blocked acceptance.

The atomic fan-out fix now records permanently superseded recipients' notices as explicitly cancelled/non-delivered while retaining their payloads and keeping temporary fences, sending deliveries and admission obligations unresolved. The actual native correction regression fails against the exact `9bc29f4f…` baseline and closes with the fix, preserving persistent GM/Three identities and not waking the old worker. Role clarifiers address an invalid fresh-session status probe and Ash's forbidden evidence call, and require truthful current-revision reporting without denying history or inventing chronology. Their proposed step savings did not establish acceptance.

Fresh unchanged-limit four-scenario validation for `044d18fc…` completed under `.artifacts/evaluation/final-acceptance-delivery-and-judgment-r1/`. All four workflows closed, with independently judged correct results, useful Three participation, accurate human reports and no active family at observation. Arithmetic passed at 42 total steps, 6 Astra steps, 145.02 seconds and 116,230 uncached input tokens; implementation passed at 61 total steps, 0 Astra steps, 246.71 seconds and 177,040 tokens. Correction closed correctly at revision 2, confirming the delivery repair in a real trial, but failed the total-step limit at 73 steps (9 Astra, 184.35 seconds, 225,912 tokens). Wizard correctly used one fresh investigator after the direct advocate response but failed both step limits at 78 total and 11 Astra steps (440.48 seconds, 258,939 tokens). No judgment normalization was needed in this series. The aggregate remains false; limits remain 70 total steps, 10 Astra steps, 600 seconds and 300,000 uncached input tokens. Live cutover remains blocked, and the installed local package remains inactive.

The subsequent read-only trace audit identified correction-only rereads before current review IDs, invalid source citations used as stored evidence IDs, a duplicate notification after a typed advocate response, and a retrospective breach claim based only on a new prospective turn fence. Bounded instruction/schema-description clarifications address those cases and permit batching independent authorized source inspections without omitting checks. Independent review confirms unchanged executable plugin logic and all permission/review guards, with 118 independent targeted checks passing. Full verification for this candidate is 238 unit passes, one platform skip and 61 integrations. These observations do not prove future model compliance or sufficient step savings.

The audit also recorded SQLite/WAL/SHM fingerprint drift in two completed trial directories. Saved transcripts, judgments, results, fixtures and runtime files remained unchanged. The delivered diagnosis attributes the observed traffic to empty-drain lease churn in the still-loaded shared-service plugins, with captured workflow/event sequences and projections matching saved exports. Independent review cleared this blocker for fresh trials; it did not establish historical whole-directory immutability, every earlier WAL write, or zero global provider traffic. The raw-file preservation exception remains recorded. Evidence: `.artifacts/final-paid-repairs/044d-database-drift/{report.md,observations.json}` and `.artifacts/final-coordination-review/database-supplement.json`.

The single fresh `c4117f2c…` acceptance set is preserved under `.artifacts/evaluation/final-acceptance-coordination-r1/`. A local server restart cancelled the SSH tool handle, but the original remote supervisor continued. Its existing intent and process were inspected, and completion was observed without resubmitting any trial.

| Scenario | Total steps | Astra steps | Seconds | Uncached input tokens | Result |
|---|---:|---:|---:|---:|---|
| Held-out arithmetic | 44 | 6 | 236.70 | 124,181 | Pass |
| Implementation | 59 | 0 | 259.13 | 153,724 | Pass |
| Correction | 60 | 6 | 222.11 | 158,214 | Pass |
| Wizard | 56 | 11 | 601.28 | 165,971 | Fail |

Wizard exceeded the 10-Astra-step and 600-second limits and did not close: its workflow remained active, four native actors were active at observation, current acceptance responses from all Three were absent, and there was no final integrated human report. The independent judge found the substantive investigation supported but overall correctness and human reporting unresolved. It identified an unsupported claim about the chronology of Ash's response and could not confirm a claimed past execute prohibition from the available contemporaneous context. Those findings are not a new repair or permission determination. The aggregate remains false, with the original limits unchanged. No favorable-sample retry or automatic further repair loop was started.

A fresh authenticated post-trial probe found Proteus quiet: zero active sessions, running jobs and repository shells, with unchanged server PID 73208, version 2.4.5 and endpoint. Cleanup does not turn the deadline observation into a settled passing trial. The local service restarted separately, as reported by the human; its observed PID became 88856 while remaining OpenCode 2.4.3 on the same endpoint. Other local sessions were active, so no local activation was attempted.

## Local morning incident review

The human requested a read-only review of `ses_da9708b88ffeqxYu8m293ylYad` and related failures after an independent operational recovery. Native logs show 13 `ENOMEM` drain failures across that session, `ses_da9994ae9ffek4epVlPVl0eT6h`, Worldspeaker's root, and its Game Master between 08:49 and 09:25 Pacific on December 8. These shared-store failures are distinct from the later Glean inline-compatibility rejection in the prior Charon session.

The preserved WorkBrain store is `~/.local/share/rings-of-power-old/WorkBrain-713bb-council.sqlite.bak`, 11,933,528,064 bytes. Claude's recovery transcript records moving that file aside and, after human approval, replacing local service PID 20591 with 88856. A new empty store was created at the original default path. No Rings source repair or global shared `statePath` was applied. Native session histories remain, but the archived coordination workflows are not automatically resumed by the fresh store.

A read-only inspection used a private copy-on-write clone of that closed archive; neither the archive nor the live store was passed to SQLite. The old Charon root's closed workflow contains 38,718 `cancel-confirm` events whose stored full-projection bodies total 10,910,557,037 bytes. The stopped SEED workflow adds 2,435 such events totaling 756,775,669 bytes, and the newer closed Charon workflow adds 481 totaling 66,721,434 bytes. Sampled adjacent final events in all three are equal except for sequence. These are actual durable event/projection writes, not the lease-only traffic in the separate acceptance-test stores.

The cause is supported by the code: the scheduler retries cancellation every one to five seconds, `cancel` creates fresh UUID operation keys even when the durable unconfirmed status does not change, and `Store.change` appends an entire projection for every such operation. The cold-WAL fallback then calls unbounded `readFileSync(fd)` on the whole store and repeats full-image fingerprint reads. This creates a concrete storage-growth and allocation-failure chain. `ENOMEM` alone does not distinguish a runtime allocation limit from memory pressure. The newest source has an additional bounded positive idle join for closed workflows, but that fix is absent from the selected local `dist` runtime, and it does not bound unchanged retries for every unconfirmed/stopped case. Neither current source nor candidate `c4117f2c…` adds a bounded whole-file read.

There is also a goal-only startup integration gap: the failed fresh session was initialized with synthetic harness goal messages, while `rings.start` selects only `type === "user"`. Its two start attempts therefore returned `A source human objective is required`. A fix must preserve authoritative human/goal provenance; accepting arbitrary synthetic participant messages or the model's interpretation as a human source would weaken the trust boundary. These findings add release blockers; the operational reset is not evidence of an underlying code repair. Review evidence is under WorkBrain's ignored `work/rings-error-review-1796753533700066000/`.

## Local reliability repair in progress

The human subsequently prioritized a stable local installation before any Proteus migration. Work is isolated on `repair/reliability-20261208`; the selected live checkout is not rebuilt. Proteus must not receive repair commits; prepare its changes for human review only after local stability. The earlier failed acceptance series and its limits remain unchanged. No new paid acceptance set or cutover is established by this section.

The UAP incident at original root `ses_dac58ea4cffeqNIc1N3yuG0r0R` exposed a separate confirmed defect. The resolved Game Master profile lacked an explicit model. Preflight failed before native creation, but `dispatchPending` logged the error and `after` returned `failures: []` because the dispatch was still pending. Restoring only the missing global GM entry to `openai/gpt-6-luna#max` was verified through the location-specific agent GET, with local OpenCode 2.4.3 and PID 88856 unchanged. One attributed recovery notice was queued to the original root after a read-only council check showed the same unbound pending dispatch. A later read-only council receipt showed its original workflow with a GM, all Three, answered reviews, and an accepted formative visual-proxy assignment. This establishes dispatch recovery, not UAP implementation completion. A subsequent read-only check found stored and latest-turn agent `ash-nazg`; the earlier Plan-mode reply is stale and does not justify another automatic mode switch.

The isolated source now contains conditional maintenance transitions, bounded private-copy/hash operations, a total fallback deadline, bounded event iteration and streaming resume proof, cancellation retry limits, empty-drain avoidance, and immediate pre-admission errors in the calling tool's receipt. These changes are under test and are not an activation claim. The first focused repaired run passed 89 tests. The extended run passed 95 tests, including 10,000 virtual scheduler checks each for active, stopped and closed workflows; unchanged event bodies and SQLite `data_version`; eight bounded interrupt attempts; and missing-model/executor receipt regressions.

Independent review then reproduced two retry-budget defects in that intermediate repair: an unrelated session's terminal event reset another session's exhausted budget, and a stale eighth attempt could transfer its counter to a new cancellation token. It also found that ordinary `Store.change` must reject an invalid undefined callback rather than inherit maintenance-only skipping. The follow-up restricts rearming to the exact unresolved session with relevant native evidence, protects retry bookkeeping with attempt identity and the observed/resulting status token, and restores the ordinary transition contract. New regressions cover twelve unrelated terminal events after exhaustion, a Deferred-crossed eighth inspection/new token, and invalid ordinary callbacks.

The first complete offline run passed 252 unit tests with one platform skip, but failed one of 61 native integrations: a stopped root's human status turn was interrupted while an older cancellation remained unresolved. That failed fixture is preserved. The repair preserves the older obligation but does not interrupt a fresh read-only human status turn to settle it; stopped context/tool/permission fences remain binding. Focused follow-up passed 106 tests, including the exact stopped-status native case. The subsequent full run passed 255 unit tests, one platform skip, all 61 integrations, and package checks, with source/test/build-input hashes unchanged. Evidence: `.artifacts/reliability-local-verification/race-repair-1796790016304826000/`. No performance acceptance or live activation follows from these scripted results.

A separate Node 24 resource observation used a private 128 MiB sparse SQLite fixture, forced the recognized cold-WAL fallback, completed private-copy validation plus its final guard in about 559 ms, and reported 59,440 KiB peak RSS. The source fixture's size and modification time were unchanged. This is measured Node evidence, not a general peak-memory guarantee or a Bun result. Evidence: `.artifacts/reliability-resource-observations/run-1796790070026/result.json`.

Exact installed-package actual OpenCode/Bun validation remains a separate gate. Its zero-model fixture checks seeded cold-store reading, byte-size SQL, bounded iteration/replay/resume, private-copy URI validation and oversized-store rejection under the real service. The first attempt failed to find the test-only probe command, so it did not certify those checks. That failed fixture setup is preserved under `.artifacts/reliability-native-runtime/run-1796790107306021000/`; the probe was changed to an explicit directory package with bounded registration checks. No shared-service restart or repair-package activation was performed.

The retained diagnostic fixture then identified the probe loader error: the real host requires bare `@opencode/plugin/effect` and `effect` imports rather than absolute paths into a dependency copy. With those test-only imports corrected, the exact installed package `4e5f44c4643bb58d15ae1d23a4f297785268371603f42de60abba766357d1a27` passed under actual OpenCode 2.4.3 / Bun 1.4.4, using a separate service PID 53807 and port 64202. All installed runtime files matched the current compiled source. The seeded cold-store read, bounded record SQL, iteration/replay/resume, forced private-copy URI and final guard, and oversized sparse fallback rejection passed. The only provider was the local counter, and observed model requests were zero. The private service was stopped. Evidence: `.artifacts/reliability-native-runtime/host-imports-1796790405442018000/`. Shared service PID 88856 remains OpenCode 2.4.3; no live plugin cutover occurred.

The independent LR1–LR3 follow-up passed its own Node 24 bounded probes, including relevant-session-only rearming, both fresh-token races, ordinary transition rejection/deduplication, and stopped read-only status authority. It explicitly does not establish settlement of an already-running pre-Stop operation; a native Deferred-crossed old-execution/status test remains needed. Its reports are under WorkBrain's ignored `work/rings-local-repair-review-20261208/`. Wizard effectiveness and goal-only source provenance remain unresolved full-release gates. Five shared sessions were active at the latest activation-readiness check; a passing isolated package is not permission to disturb them.

The added native Deferred-crossed test reproduced that missing case. An already-admitted, uninterruptible fixture tool was held across Stop. Fresh original-human status input was queued while the old operation remained unfinished. The saved sequence shows human input setting `humanExecution=true`, followed by the old root terminal event clearing it; the next status execution is then fenced and cancelled. No new write was admitted and no unknown operation was replayed, but the status request did not complete. Preserve this failed test and its fixture: `.artifacts/native-adapter-validation/pre-stop-crossing-status-r1-0fMftx/`. That targeted failure superseded the earlier 255-unit/61-integration result for the then-current source.

The receipt repair now separates native original-user provenance, generation ordering, classification, read-only status eligibility, and cancellation settlement. Stop atomically records marker intent before admitting its exact nonresuming native marker. Root-scoped durable sequences, never callback arrival time, associate fresh sources with generations. Missing optional receipts remain unverified; scope reload invalidates historical execution exemptions. The native Deferred fixture passes with one old operation completion, zero new writes, one original dispatch, successful status and stopped lifecycle. Another actual-SDK fixture verifies two acknowledged Stops and a fully finalized/reopened plugin scope: old sources retain generations 0/1, fresh status uses generation 2, original IDs appear once, and no child admission is replayed. Lazy agent-listing alone did not mount the new session plugin; preserved failed fixtures precede the corrected zero-model `rings-doctor` readiness boundary.

Receipt startup initially broke indexed-corrupt-record isolation. Per-record initialization catches and guards now preserve unrelated sessions and fail managed operations closed; scope-persistence failures cannot retain an old execution exemption. Independent review identified three further edges: per-source conflict quarantine (NS1), ordinary engine input minting receipt-free eligibility (NS2), and duplicate terminal side-effect ownership (NS3). The repair preserves conflict facts through newer/lower/equal-cursor receipts, derives eligibility from current native proof, and grants cancellation rearming only to the invocation whose receipt transaction actually applied. NS2/NS3 passed independent focused probes; the final NS1 follow-up passed 48 ordering permutations and 15 malformed-proof rollback cases with unchanged production hashes and no new issue in its bounded scope. Reports: `monotonic-followup.{md,json}`. Older failed and partial review reports remain preserved under WorkBrain's ignored `work/rings-native-status-review-20261209/`.

Stable-input offline verification passed **278 unit tests, one platform skip, all 63 integrations**, build and package checks. Evidence: `.artifacts/reliability-local-verification/receipt-repair-1796794252682494000/`. Its exact installed tarball SHA-256 `1b4d53a9fb15a99bf14103bda97f5b0b8aa39c54f452d758395b012983e3ad44` separately passed actual OpenCode **2.4.3 / Bun 1.4.4** bounded storage and native queued/cancelled original-source checks with **zero model requests**, using isolated PID 78590, port 54158; that private service was stopped. Evidence: `.artifacts/reliability-native-runtime/receipt-repair-1796794336159/`. Documentation added after packing is not retroactively present in that package. No live activation, paid acceptance, or Proteus repair follows from these results.

A subsequent actual-SDK regression passes the supported manual startup path: synthetic-only input cannot start a workflow; a fresh normal original-human objective in the same root supplies its exact ID/text, while native GM denial still prevents child creation. Evidence: `.artifacts/native-adapter-validation/manual-original-objective-1qtCpk/`. Automatic goal provenance remains unsupported; the operator guide documents the explicit manual path rather than promoting synthetic goal prefixes or model interpretations.

A zero-model source-contract probe also reproduces missing origin sequence/operation in internal message envelopes, independently of arrival order. Its intentional red evidence is `.artifacts/reliability-message-origins/red-1796793593808/`; it is not a model-behavior trial. Wizard chronology/consumption/performance repair and paid closure acceptance remain separate unresolved release work. The failed `c411` aggregate and original limits remain unchanged.

### Local reliability activation and storage incident

The unrepaired store continued growing before activation and reached approximately 124 GB. The human reported a completely full disk and deliberately deleted the coordination stores, the old archive, and installed release directories. This is an explicit exception to the original history-preservation objective, not a repair performed by the assistant. Deleted coordination history was not restored or recreated. Native root session IDs were subsequently read successfully. No old assignment was automatically restarted.

The exact `1b4d53a9…` archive survived under the earlier installation receipt. Its 39 runtime files were restored and matched the compiled source. Dependencies were shared from the existing exact-version installation; no dependency copies or network installation were required. The runtime files total 450,300 bytes. That deployment passed a new actual OpenCode 2.4.3/Bun zero-model storage/input-receipt check before selection. A watcher-only rehearsal had already proved that an unrelated native model request and a native shell survive replacement and complete without retry.

The live watcher-only switch changed only the global Rings package reference. Native service PID **14105** and endpoint `http://127.0.0.1:49374` remained unchanged. Each loaded location reported one active Rings plugin from the selected release; unrelated configuration and plugin inventories matched. Five new coordination stores remained at **45,056 bytes each** across the postcheck, and the scheduler reported zero failures. Evidence: `~/.local/state/opencode/recovery-backups/rings-live-activate-1796841329318/{result,postcheck}.json`. No service restart or explicit location reload was issued. The earlier user-reported restarts are separate events and are not included in this unchanged-PID claim.

The post-restart full test attempt passed the native cases but failed package setup because the offline registry cache had been deleted. Its 63/64 integration result remains failed; it is not a current full-suite pass. No package-install retry or dependency copy is required to keep the tested local repair active. A later diagnostics-only change distinguishes the scoped 2.4.3 reliability evidence from the retained prior full 2.4.5 contract marker. Its 36 focused checks passed; exact-package native diagnostics validation and deployment are recorded separately when complete. Broader Wizard effectiveness, paid release acceptance, and Proteus preparation remain incomplete.

### SEED behavioral findings: classification and regression scope

The human supplied a separate read-only handoff for SEED root `ses_db132119effeFktoJ0iSkBiG0I`. It is additional evidence, not authorization to retry cleanup or change operation fences. Its independent synthesis did not inspect Rings source or coordination storage. Do not present its behavioral observations as confirmed source-level defects.

| Repair item | Existing coverage | Separate investigation or test required |
|---|---|---|
| SEED-1: stale assignments after parent corrections or compaction | Exact original-human correction already invalidates affected assignments and dependency/ownership closure. Current context injects the latest objective and assignment ID. | Establish whether the parent correction was classified, which assignment depended on the retired fact, and what revision the GM saw. Add a compact authoritative status digest test. Evidence-linked within-revision supersession needs explicit ownership and acceptance semantics; ordinary participant prose must not become human authority. |
| SEED-2: assignment authority and capability | Reported actors and descendants become read-only. Rework accepts only owned current reported/blocked work. Native permission/depth checks remain authoritative. | Add errors that report current assignment state, owner and legal next action. Inspect the actual transition records before labeling a running-state rework refusal a logic bug. Capability declarations and resolved-policy checks need a separate design/test; keyword guessing from prose is not a safe permission check. |
| SEED-3: unknown operation outcomes | Native creation/delivery reconciliation already requires exact positive receipts; absence does not authorize replay. | Test external-operation identity separately from local transport/wrapper identity, including unknown-to-failed resolution. A local PID or timeout cannot identify or settle a remote operation. Do not infer a shell-operation receipt from a Rings native-child receipt. |
| SEED-4: stalls and unavailable stores | Native idle without `rings.result` can block the assignment and notify its owner. Store-open failure disables managed execution. | Bounded path/size/native-cause diagnostics are being added. A progress watchdog for repeated turns without evidence/results remains a separate regression and design item; waiting for human/native input must not count as failure or trigger paid work automatically. |
| SEED-5: incident separation | UAP missing-model failure and WorkBrain store growth have independent evidence. | Preserve attribution tests/report assertions: PID 34079 was local; EAGAIN does not establish deadlock; goal pause is not a proved current cause; no OpenCode permission prompt blocked SEED, but worker capability restrictions were real. |
| SEED-6: comparator results | Failed evidence remains historical; no cleanup pass is established. | Preserve run03 `IndexError` with zero checked paths/payload and parent04's failed debugfs result with `wait_consumed=true`, zero checked payload. These are comparator outcomes, not Rings code defects or cleanup authority. |

SEED handoff provenance: read-only Ergo session `ses_da828305fffesec95VCmZcmRFJ`, independently synthesized in `ses_da8022fb0ffeS70qbNGyit2sjO` and `ses_da7eabe8dffeoNRRQODhiMk9Vm`. No cleanup retry, original/fence change, paid test, commit, or cutover follows from that handoff.

## Earlier model-trial evidence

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

The current 2.4.3 dependency audit reports 30 findings: 16 moderate, 6 high, and 8 critical. See `.artifacts/ported-local-repairs-20261208/dependency-audit.json` and `docs/dependency-review.md`. The earlier 2.4.5 audit reported 27 findings and remains preserved. No security-clean claim is made. OpenTUI 0.9.9 declares Node >=26.4 while the Proteus build runner uses Node 24. The tested native OpenCode runtime passed terminal and service checks; that does not remove the upstream engine warning.

A fresh full-source Sol review is preserved in `.artifacts/final-independent-review/review.json`. It found no material correctness regression in the two matched held-out arithmetic results, but identified engine and adapter safety gaps. The eleven reproducing probes are in `test/lifecycle-gaps.test.ts`; their pre-repair failure evidence is `.artifacts/confirmed-lifecycle-gaps.log`. A green earlier scenario suite did not establish these invariants.

The independent native-admission review then passed 25 focused tests. It verified actual approval/rejection and ordered resource rules, progress-before-prompt ordering, per-step child context hooks, stable-ID deduplication after lost sender receipts, depth enforcement, and child discovery. It also established that a busy interrupt returns before the session becomes idle, so return alone cannot confirm cancellation. See `.artifacts/admission-review/review-summary.json` and the accompanying native source excerpts.

Permission tests exposed a real child-profile override and a mistaken test expectation. Native role profiles are local to the role; a parent profile that forbids direct editing is not an inherited session restriction. Explicit ancestor session restrictions remain delegation limits, and the child's own profile must remain effective. The earlier failed parent-profile inheritance assertion is preserved and explicitly corrected, not presented as a repaired security defect. Later durability tests passed fresh SDK host reopening, two fully exited/replaced Node processes on the same native database, and native summary compaction. Retrying the accepted message added zero model requests or task executions, while a new ID executed normally. This is not abrupt-crash, concurrent multi-process, provider-native checkpoint, or restart-plus-compaction proof.

The expanded native-admission suite passed 32/32 after repair of the missing-rule versus explicit-ask distinction. It includes live ancestor tightening, Always-grant caps, native depth, progress ordering, child step hooks, restart deduplication, and compaction. Explicit asks still require approval; unmatched rules do not create an extra approval. Evidence is frozen under `.artifacts/admission-review/`.

The requested Glean Experimental Opus 5.5 max review initially failed: the provider withheld reported backend activity. The healthy local bridge was not restarted. After explicit human approval, a new text-only attempt returned substantive feedback without tools. It recommended an intent/fence/outcome obligation model, immutable closed projections, current owner-chain authority, dependency-closed correction retention, explicit reconciliation, notification-based review windows, and bounded exhaustive adapter interleavings. These recommendations informed the implemented repairs and native API fact tests; subsequent independent source reviews passed within their reported scope. The human also requested a separate Glean Experimental Carbon text-only review with the same evidence and the Opus recommendations. It completed successfully and was followed by a fact-reconciliation round. Its useful additions were post-admission child failure/stall handling, protection against plugin-initiated interruption becoming a false human Stop, missing-rule versus explicit-ask permission tests, and an isolated live-service cutover rehearsal. Its first claim that interrupt return confirms busy cancellation was disproved by the native test and retracted. Its initial worker-default inference was unproven; the later explicit missing-rule test established the narrower real defect. We did not adopt a proposed review quorum: bounded unavailable participation remains advisory and visible, while final release trials require actual responses from all Three. There is no usable source-inspection result from the withheld attempt.

The controlled Wizard follow-up `current-wizard-1796691691422430000/0` closed and passed independent correctness, routing, and useful-participation review, but failed the 600-second end-to-end deadline. At observation, the Wizard and all Three were idle; the Game Master had just completed acceptance and both it and Ash-nazg were busy. This shows a deadline failure, not proof of an indefinitely leaked child. It remains a failed bounded trial. Native source facts and repaired lifecycle checks must settle the stronger closure claims before cutover.

Four parent-owned native store-isolation checks passed during integration: an unrelated corrupt row does not break non-Rings work; a matching corrupt Rings record fails before a model request; a rejected non-SQLite store leaves unrelated work and the original file mode/content intact; and mid-turn corruption does not release a native write. Evidence: `.artifacts/store-isolation-preintegration-r2.log`. These are intermediate checks, not a substitute for the final stable-source suite.

The archived legacy runtime was checked directly: it used native session metadata/history, not the new SQLite default path. Its runtime files were only `plugin.ts`, `native-stop.ts`, and `tui.ts`. There is no legacy `council.sqlite` collision to migrate. Unsupported development store shapes remain preserved artifacts. Evidence: `.artifacts/legacy-storage-review/`.

The r2 follow-up repairs quarantine known uncertain participants after reload, support evidence-based abandoned-admission and delivery reconciliation, remove side-effecting authority after reporting, require native quiescence before component acceptance, and provide direct typed read-only control without generic JavaScript execution. Concern replies and notification references bind to the exact disposition version. Durable positive receipts repair missed notification bookkeeping; a late receipt cannot atomically resurrect a known failed review or concern. Scoped atomic-guard tests passed 100/100. These process checks do not make native I/O atomic with SQLite.

The prepared cutover tooling passes 35 synthetic safety checks normally and under Python `-O`, including location-bound shell scans and unchanged native service identity across file writes. The separate live-verifier checks pass 37/37 in both modes. Dependency expectations now match the 2.4.3 packages; actual Proteus server/CLI guards remain 2.4.5. The installer binds reviewed source, tested build inputs, compiled runtime, tarball inventory, and installed bytes; apply preflights both configs, preserves metadata and unrelated settings, and journals unknown outcomes before mutation. A completed file-write journal explicitly does not establish runtime activation. The immutable Proteus package is installed and its exact rehearsal passed; live configuration cutover has not occurred.

The r3 review identified successful early results being mistaken for uncertain admission returns and Stop stranding demonstrably unstarted assignments. It also identified a conditional reservation gap for recorded background work after native failure. Repairs passed 89 native scoped checks, including four early-result interleavings, and 103 engine checks with one platform skip. The later independent full-source review and ported-delta review found these addressed with no unresolved safety blockers in their reviewed scope. Evidence is under `.artifacts/native-lifecycle-r3/`, `.artifacts/engine-r3-repairs/`, `.artifacts/final-independent-review-r4-native/`, and `.artifacts/ported-local-repairs-20261208/independent-review.json`. Lexical path aliases remain an explicit scope limit, not a filesystem-sandbox claim.

The installed-dependency native test exposed a separate failure: actual Code Mode `tools.rings.start` reported “Cannot convert a Symbol value to a string” before permission ASK, with zero workflows. Loader registration alone did not prove installed execution. The cause was Effect 4.1.0 private parser sentinels crossing dependency copies. An owning-copy Standard Schema adapter preserves strict runtime validation and native JSON Schema projection. The actual packed/installed regression now passes ASK→REJECT→FAILED without diagnostic transforms; no GM child/request is created. This check also passed in the complete ported 2.4.3 dependency suite.

The four preregistered final model trials and their independent evaluations are complete, but release acceptance is blocked by the failed Wizard trial. Further Wizard remediation and another paid candidate validation require a new explicit direction rather than an automatic retry loop. No live configuration apply is authorized by these failed gates. Proteus cutover and latest-package local activation remain unperformed; a future attempt requires current passing gates and a fresh safe work/configuration window. Local session recovery is separately verified above and is not evidence that the final model-trial limits passed.

Process guarantees do not establish model correctness, a filesystem sandbox, or distributed exactly-once execution. An uncertain native start is not permission to retry. No automatic legacy migration or legacy execution path is present.

## Worldspeaker orchestration regression — December 19, 2026

Scope: verify current behavior against the failure sequence reported for root
`ses_db88e4825ffeMbV2UiDm82UH0W`, workflow
`workflow-73b458a70f06525c16d96a00`. Do not resume that council, migrate its
store, contact its machines, deploy a plugin, or start paid model trials.

### Version provenance

- Source baseline: `d3676f8b5ca3632177e3bf44ada4a3cacf08ecd8`, package
  **1.1.0**. This change adds regression coverage and this validation record;
  it does not change production TypeScript.
- The active WorkBrain plugin is a separate **1.0.0** package at the selected
  `242b17b5…-d83ca1c-latest/package` release path, not this checkout.
  Its 17 JavaScript runtime modules have inventory SHA-256
  `bf946ef3117250d241ca5226c00c5f738678decb98d9a9a6cb742e8c27c854bd`.
  The observed shared service is OpenCode **2.4.3**. The directory label is not
  proof of a source commit. Direct engine inspection confirms this installed
  package lacks the new decision, goal and idle-progress methods.
- The retained historical projection has no decision or goal extension and
  records no package/runtime revision. At this inspection it is active at
  sequence 492, with four objective revisions, four evidence records and no
  pending human inputs. This is a later snapshot than the original review;
  it does not establish completion of the implementation. Exact historical
  runtime bytes remain **unverified**, not inferred from today's install.
- Inspection used a private SQLite backup of the cold store. The source had
  no WAL/SHM before or after the backup, and its hash, inode, size and mtime
  were unchanged. No original workflow transition or configuration write
  was performed.
- The isolated candidate archive is
  `d1167fd184512f1cb5b410b5e8d17e5f38fbf6cf3e9727106ee916560f5f30fa`.
  All 23 runtime modules match the current compiled source. Its clean npm
  installation has separate copies of OpenCode core/plugin/schema **2.4.3**
  and Effect **4.1.0**. The archive predates this validation prose; this
  record is not retroactively inside it.

Detailed inventories, observed plugin selection, read-only snapshot identity
and installation receipts are under `.artifacts/worldspeaker-regression/`
in `provenance.json`, `candidate-clean.json` and `bounded-install.json`.

### Disposition of the historical findings

No new production-code defect was reproduced. The demonstrated gap was the
absence of a single regression combining these transitions. The new
`test/worldspeaker.test.ts` and `integration/worldspeaker.test.ts` exercise
the existing authority, decision, correction, progress and acceptance paths.

| Finding | Disposition and evidence | Limit |
|---|---|---|
| Worker reporting fences GM | Already addressed: a reporter becomes read-only while GM remains active and accepts independent results. A deliberately mistaken GM yields, receives an authoritative idle-ownership notice and continues. | Historical participant prose alone does not prove the runtime denied GM. |
| Narrow authorization stales all audits | Already addressed through the versioned human-decision path: one native authorization completes while GM accepts two unrelated audits; objective, audits and original evidence remain unchanged. A later bounded material correction retains those outcomes with explicit evidence applicability. | Arbitrary free-form confirmations are not automatically parsed as native question receipts. Ash still owns semantic classification and accurate dependency declarations. |
| Ash takes over implementation | Existing native edit admission rejects an unassigned Ash write. The only successful native repair write belongs to the assigned worker, and tests/user notes remain unchanged. | This is not arbitrary-shell, MCP or filesystem sandboxing. Model compliance on all possible execution routes is not established. |
| Active council silently stops coordinating | Existing event-driven progress supplies one actionable notice for an unchanged reported outcome; the native fixture demonstrates recovery from the false restriction. Stop, pending human classification and unknown admission remain binding. | This is not a universal liveness guarantee for every model, external failure or undeclared dependency. |
| Agent switch strands human input | Native Plan input survives with its exact source. GM is fenced pending classification. The next authorized Ash turn classifies that source without another question; existing `goal-handoff` integrations separately exercise automatic active-goal mode handoff. | The combined fixture uses an explicitly identified test-harness wake after mode selection; it does not claim autonomous wakeup without a native goal. |
| Later implementation bypasses current evidence | Native component work runs the real local regression before and after repair. Final acceptance rejects a passing check made before component acceptance, then succeeds only after a fresh GM check and current plan/change/acceptance reviews. | The local invoice fixture is a structural substitute, not Worldspeaker gameplay or production verification. |
| The Three do not oversee implementation | All Three inspect actual source for the initial plan and the corrected plan, material change and acceptance: 12 source-backed opportunities, nine current responses at closure. | Actors are scripted; useful independent judgment by paid models remains a separate evaluation. No objection quota or unrelated Wizard change was added. |

The original live installation and historical council remain unchanged.
Installing current code and explicitly upgrading/recovering an existing council
are separate, authorized operations; passing this regression performs neither.

### Verification conditions and preserved failed attempts

Use Node **24.22.1**, not the shell's default Node 22. The first full verification
was terminated by the outer 120-second command budget; it is not a suite pass.
With a sufficient outer budget, 452 unit tests passed (one platform skip), and
100 of 101 native integrations passed; the unchanged clean-install integration
hit its 60-second npm install timeout.

The first separate online installation was explicitly terminated and its empty
prefix retained. A fresh offline attempt failed `ENOTCACHED` for `extend`.
These observations did not prove the registry was down: bounded registry ping
and metadata reads succeeded. A fresh clean installation then succeeded in
31.7 seconds using `--prefer-offline --fetch-retries=0 --fetch-timeout=10000`.
These are per-invocation fetch settings, not registry/configuration changes.
Earlier host-peer-only installed checks are retained separately and are not
substituted for the later clean dependency graph.

The earlier failures remain in `verify-current.log`,
`verify-current-extended.log`, `candidate-install.log` and
`candidate-offline-install.log`. Final verification and clean installed-native
observations are recorded separately; assertions, test timeouts and prior paid
acceptance limits are unchanged.

Final `npm run verify` **passes**: build, **452 unit passes with one platform
skip**, **101 native integration passes**, and package checks. The invocation
uses Node 24.22.1 and the same bounded npm fetch settings above via
`npm_config_prefer_offline=true npm_config_fetch_retries=0 npm_config_fetch_timeout=10000`.
The installed-package integration itself remains unchanged and verifies actual
native permission rejection across distinct dependency copies. Its archive is
`7b7ac318b3ec82ab4ed14547e5623ec5ad221b96fc2755aef4f240c48302d731`;
documentation differs from the earlier candidate, not production runtime.
Evidence: `verify-final.log`.

The clean `d1167fd1…` installed candidate separately passes **35 targeted native
integrations**, including the Worldspeaker sequence, decision isolation,
GM/Wizard routing, genuine permission refusals, Plan/goal handoff and idle
recovery. Its Worldspeaker scenario closes with one human dialog, two retained
audits, nine current review responses, one assigned-worker edit, and an actual
failing baseline followed by passing worker and fresh GM tests. Unassigned Ash
editing and stale integrated acceptance are both rejected.
Evidence: `installed-clean-native.log`.

That same clean candidate passes the separate real OpenCode **2.4.3 / Bun
1.4.4** service smoke (zero model requests) and six HTTP/RPC/real-TUI recovery
checks (zero provider requests). Evidence: `installed-clean-smoke.log` and
`installed-clean-recovery.log`. These are actual native runtime observations,
not a version label on the in-process Node SDK.

The clean installed candidate also passes all **six real terminal Stop cases**:
active, idle, question dialog, remapped key, nested isolation and council report.
The nested case preserves an unrelated native worker, and the council report
renders without a model call. Cleanup confirms the test sessions are inactive.
Evidence: `installed-clean-stop.log`. A separate source-runtime run also passes
all six cases in `native-stop-source.log`.

No fresh paid-model trial was authorized or run. Consequently these checks
establish the exercised runtime guarantees and scripted coordination, not
universal model compliance, production gameplay, a shell sandbox, or an exact
historical runtime identity.

## Current-environment upgrade — December 19–20, 2026

The new target is Rings **1.2.0**, OpenCode core/plugin/schema/SDK and development
CLI **2.6.5**, TypeScript **7.1.2**, Node types **26.6.12**, build Node **26.15.1**
and npm **12.2.3**. Latest stable targets were read from the configured registry,
nodejs.org and official GitHub action releases. The source `main` still matches
upstream `d3676f8`; existing uncommitted Worldspeaker regressions are preserved.
No commit, push or merge is implied by the source update.

Effect **4.1.0** is an explicit compatibility exception to upstream 4.2.1:
OpenCode 2.6.5 itself pins 4.1.0. Its official CLI embeds Bun **1.4.4**, not
standalone latest Bun 1.5.0. No unsupported embedded-runtime or transitive host
ABI override is used. The current dependency audit remains non-clean: **24
findings (16 moderate, 8 high, 0 critical)**, with no changes proposed by
`npm audit fix --dry-run`. See `dependency-review.md`.

The first upgraded full suite passed **452 units (one platform skip)** but
exposed five integration failures. They were traced to npm 12's map-shaped pack
output, a self-contained child-process fixture's missing version binding, changed
native wake authority, and historical native scheduling/timestamp assumptions.
The tests now label the SDK actually executing them, use the host's built-in
goal plugin rather than injecting its internal service-dependent definition,
hold a genuine native turn open while duplicate wake-authorized inputs queue,
join admitted reviewer families before SDK shutdown, and exercise a real
post-closure wake even if the host cancels the earlier queued wake first.
The original message-count, work-count, permission and fresh-acceptance
assertions remain. Forced stale-busy safety coverage remains in unit and
stopped-root native tests; native timestamps are never forged to reproduce an
upstream defect that may now settle sooner.

The subsequent full verification passed **8 deployment-tool tests, 452 units
with one skip, and all 101 integrations**. Evidence:
`.artifacts/environment-upgrade/release-1.2.0/verify.log`. That preparation was
deliberately not accepted as an immutable release: the source-identity guard
detected ongoing diagnostic improvements and refused packaging. Its logs and
intent remain retained, not overwritten. The final immutable release must pass
its own preparation and installed-native gates.

Actual isolated OpenCode **2.6.5** service/Bun smoke passes with zero model
requests. Six HTTP/RPC/real-TUI recovery checks pass with zero provider requests;
all six real terminal Stop cases pass, including unrelated-worker isolation
and model-free council reporting. Source-run evidence is
`native-smoke-first.log`, `native-recovery-source.log` and
`native-stop-source.log` under `.artifacts/environment-upgrade/`.

Read-only inventory found **28 stores**: 25 empty stores, two active historical
councils, one stopped council, and two closed councils. Consistent private
snapshots pass SQLite quick-check. Source main-file bytes and metadata were
unchanged by backup. All private copies replay exactly; explicit writer upgrades
to epoch 2 and additive stopped-council upgrades preserve identities, objective
revisions, evidence and raw event prefixes. Repeated council upgrade is
idempotent; closed histories stay closed. Private copies retain unconfirmed
cancellation obligations rather than fabricating native receipts. This is
engine/store rehearsal, not proof of live native quiescence or authority to
upgrade an original store. Evidence: `store-inventory.json` and
`migration-rehearsal.json`.

The original Worldspeaker projection remains active at sequence 492. Its native
context confirms later Ash implementation reports and a handoff, but those
reports do not independently establish present remote source or production
correctness. One historical cancellation is unconfirmed. The source is not on
this Mac; no Worldspeaker remote host was contacted and no production behavior
was claimed. Preserve all four objective revisions: short later corrections
must not be mistaken for a replacement of the original product requirements.

Operational tooling now separates read-only version/drift checks, immutable
release preparation, archive/installed-content verification and explicit
installation into a new prefix. It never edits live configuration, starts paid
trials, migrates a store or resumes a council automatically. Doctor also reports
the store writer epoch. CI uses current Node and verified latest action releases;
Dependabot proposes grouped OpenCode updates rather than permanently ignoring
them. Local workflow edits are not evidence of a hosted CI run.

Live activation remains a separate gate. The last observed shared service and
global plugin selection are still **2.4.3 / Rings 1.0.0**. Project selections
include a mutable SEED checkout and a separate uap-observatory wrapper. Both
must be reconciled without changing archived backups or unrelated settings.
At inspection another non-Rings session is running alongside this upgrade.
Coordinate authorization and safe quiescence before shared-service replacement.
Paid trials and Worldspeaker resumption remain unperformed.

### Repeated-run compatibility finding and repair

Repeated 2.6.5 runs exposed a real stale native-activity defect after the earlier
passing suites: an answered/finished reviewer could retain a busy timestamp
and a `native-execution:*` background record. Acceptance rejected that record
before attempting the already-supported positive native idle join. A separate
correction run also hit its unchanged deadline. These failed preparations are
retained; they are not release acceptance.

The deterministic regression fails before repair with “Native admission or
background work remains unconfirmed” despite a positive current native join.
The repair reuses `nativeIdleProof` for execution-only bookkeeping, guarded by
workflow sequence, exact activity token/session and acceptance lease ownership.
It runs before integrated/component acceptance and in existing reconciliation.
Component inspection is restricted to the reporter's subtree. Unknown
admissions, cancellations, failed/timed-out joins, newer native epochs and
changed activity records are not cleared. Native timestamps are never rewritten.
Seven focused tests verify the positive case, five refusal boundaries and
independence from an unrelated uninspectable actor. Evidence:
`stale-activity-before-fix.log`, `stale-activity-after-fix.log` and the subsequent
native-lifecycle checks in `.artifacts/environment-upgrade/`.

The Worldspeaker fixture now waits for actual superseded-writer cancellation
and reviewer cleanup before exercising the intended next write and stale-proof
refusal. It does not spend its original bounded call budget repeatedly
attempting known conflicts. All original work/evidence assertions, the 160-call
guard and original test deadlines remain. Three consecutive paired native
Worldspeaker/correction runs pass in about 11 seconds each in
`joined-boundary-reproductions.json`. These are scripted native regressions,
not paid-model reliability trials.

The CLI has since been upgraded in all three known nvm prefixes to **2.6.5**,
with byte-identical executables. Default nvm is **26.15.1**, with npm **12.2.3**.
A private **5,096,312,832-byte** WAL-aware OpenCode backup passes quick-check
and has a retained SHA-256. An original-root Stop succeeded for the old Rings
development council, preserving its identities/objectives/evidence. The old
Worldspeaker plugin refused Stop because its cold store is behind a persisted
storage fence; its projection stayed unchanged at sequence 492. Do not delete
the fence or retry through an unknown outcome. Its verified newer runtime must
be activated first. Another non-Rings native session still blocks an
uncoordinated shared-service restart. The old SSH control sockets are absent,
so current remote Worldspeaker artifacts remain unverified.
