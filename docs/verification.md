# Verification and evaluation

- **VER-001:** Acceptance checks MUST trace to the human goal. A worker MAY
  propose checks but MUST NOT weaken existing requirements.
- **VER-002:** Verification MUST apply to the current goal revision and
  identified artifact versions. An affected artifact change MUST invalidate
  prior verification for the changed subject.
- **VER-003:** The system MUST use direct checks where adequate. It MUST add
  judgment-based review when the remaining uncertainty or consequences
  require it. Reviewers MUST receive requirements and artifacts, not only the
  author's explanation.
- **VER-004:** The system MUST check the integrated result after combining
  contributions. It MUST disclose unresolved limitations at delivery.
- **VER-005:** The system MUST retain contrary evidence and MUST NOT claim
  completion without the required checks. A fresh reviewer reduces shared
  conversational influence but does not guarantee independent errors.
- **VER-006:** Comparative evaluation MUST include capable single-agent
  baselines, comparable tools and authority, fixed acceptance criteria, total
  cost, and repeated trials where variability can affect the conclusion.
- **VER-007:** Before expanding a model's responsibility, the project MUST
  evaluate changes on held-out tasks. It MUST compare configurations at similar
  quality, time, or budget constraints.

## Acceptance scenarios

These are specification scenarios, not claims of passing tests. Stage numbers
refer to the [roadmap](roadmap.md). Each scenario requires a recorded test
result, relevant event IDs, and the indicated evidence.

Use deterministic tests for coordinator behavior, integration tests for real
OpenCode storage and native records, and interrupted-run tests for recovery.
A fake storage adapter alone does not prove OpenCode persistence behavior.

| ID and requirements | Preconditions and trigger | Expected behavior and evidence | Stage |
|---|---|---|---|
| `S01` AUTH-002, ARCH-001, CON-001, CON-004, CTX-001, MODEL-001, MODEL-002, RUN-003, VER-001 | Valid goal; delegate one bounded task | Assignment, effective request, artifact, checks, and delivery are linked | 1 |
| `S02` ARCH-002, AUTH-002 | Small authorized goal; complete directly | Direct work has scope, usage, verification, and delivery records | 1 |
| `S03` CON-002, CON-003, REC-002 | Submit missing fields or an invalid evidence reference | Reject without transition; retain validation error | 2 |
| `S04` REC-005, STATE-001 | Redeliver an event, then send conflicting content under the same identity | No repeated effect; record and quarantine conflict | 2 |
| `S05` MODEL-001, MODEL-002 | Model unavailable, variant unsupported, or effective selection differs | Fail visibly; record selection evidence; do not silently substitute | 2 |
| `S06` STATE-003, REC-003, VER-002, VER-005 | A required check fails; then an artifact changes | Preserve failure; use new repair attempt; invalidate affected verification | 2 |
| `S07` STATE-005, FAIL-005 | Change the goal while a worker runs; receive its old result | Assess affected work; retain stale result; do not advance current work without relevance decision | 2 |
| `S08` ROLE-001, RUN-001, RUN-002 | Worker requests denied access or launches a child | Deny action; record effective permission and rejection | 2 |
| `S09` BUD-001, BUD-002, BUD-003, BUD-004 | Exhaust budget; race two reservations; delay usage | Reject excess dispatch atomically; hold unresolved exposure; record usage and reservations | 2 |
| `S10` AUTH-003, FAIL-003, FAIL-005 | Cancel active worker and tool; receive a late report | Stop dispatch, address processes, reconcile effects; late report does not restart work | 2 |
| `S11` FAIL-002, FAIL-004, CTX-005 | Interrupt after an external action but before success is recorded | Reconcile sessions, artifacts, and action outcome before retry; retain unknown state if unresolved | 2 |
| `S12` STATE-002, CON-003 | Worker becomes idle without a valid result | Do not mark complete; record reconciliation | 2 |
| `S13` OWN-001, OWN-002, OWN-003, VER-004 | Concurrent changes conflict or integrated checks fail | Serialize or isolate ownership; retain failure and check integrated artifact | 4 |
| `S14` ROLE-002, ROLE-003, CTX-002, CTX-003, CTX-004 | Activate recovery or retrieve workshop material | Relevant resources and instruction sources are recorded; no automatic full conversation or persona | 3 |
| `S15` MODEL-003, MODEL-004, MODEL-005, RUN-004, RUN-005 | Exercise configured routes and a bounded Luna failure | Capture route and usage; verify pin; escalate with evidence; no routine LLM supervisor | 3 |
| `S16` AUTH-001, ARCH-003, REC-001, REC-004 | Revise a goal, inspect durable records and initial dispatch | Human intent stays distinct; records retain history and links; only one execution assignment starts | 2 |
| `S17` STATE-004, VER-003, VER-005 | Deliver with outstanding uncertainty and no explicit approval | Report limits and appropriate review; record delivery without human acceptance | 2 |
| `S18` FAIL-001, FAIL-004, BUD-003 | Transient failure and restart with unresolved reservation | Bound retries with delay; preserve reservation and reconcile before release | 2 |
| `S19` VER-006, VER-007, MODEL-004 | Compare routing on representative and held-out tasks | Record comparable baselines, repeated trials, total cost, and held-out results | 4 |
| `S20` ARCH-004, ARCH-005, PERSIST-001 | Run a managed goal and inspect its records | Native records supply available execution facts; managed metadata links identities; no separate Rings database or private database access | 1 |
| `S21` PERSIST-004, PERSIST-005, PERSIST-008, BUD-002 | Concurrent handlers and plugin instances reserve capacity for one goal | All use one coordinator; valid reservations are saved without lost updates or oversubscription | 2 |
| `S22` PERSIST-004, PERSIST-008, OWN-002 | Two goals share a project limit or workspace | Coordination covers the shared resource; unrelated model execution need not serialize | 2 |
| `S23` PERSIST-005, PERSIST-006 | An update throws or is cancelled while waiting | Lock releases after failure; a cancelled waiting mutation never runs | 2 |
| `S24` PERSIST-002, PERSIST-007, STATE-006 | A read or write fails, a write outcome is unknown, or metadata format is unsupported | No unrecorded dispatch; reject unsupported data without overwrite; reconcile uncertainty | 2 |
| `S25` PERSIST-009, PERSIST-010, STATE-007, STATE-008 | Reload or stop during update or dispatch; receive a worker report before session termination | No overlapping controller writes or blind relaunch; retain capacity until native execution is reconciled | 2 |
| `S26` PERSIST-001, PERSIST-003, PERSIST-010, PERSIST-011 | Delete a referenced native session; inspect retention and export across lifecycle events | Report missing references; preserve required history; document observed retention and deletion behavior | 2 |

Routine readiness also requires evidence for the shared coordinator, managed
storage, reload handover, and interrupted-dispatch recovery.

## Comparative evaluation

Define representative tasks and fixed acceptance criteria before trials. Give
configurations comparable tools and authority. Include Astra and Sol
single-agent baselines where relevant. Repeat trials when variability could
change the conclusion.

Measure human acceptance, completion, total spend including failed runs, time
to accepted completion, defects, regressions, review and intervention,
coordination, verification, repair, and unnecessary delegation.

Compare outcomes at similar quality, time, or budget constraints. A cheaper
but weaker outcome is not automatically better. Set decision thresholds before
the evaluation; this specification does not invent them.

## Readiness

Routine use requires evidence that effective model settings and permissions
hold; budgets include auxiliary work; duplicate, stale, and cancelled work
cannot corrupt state; concurrent work has an integration path; verification
matches the delivered artifact and current goal; recovery handles interruption;
and the human can inspect outcome, evidence, cost, and limitations. Evaluation
must identify where delegation helps and where single-agent work is preferable.
