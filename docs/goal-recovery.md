# Goal-preserving recovery

A council coordinates the human objective, not merely its latest task list. New
councils keep an original `objective` requirement plus any additional requirements
registered by GM. Delivery uses behavioral evidence; an assessment requested by
the human uses assessment evidence. A failed product check and a successfully
completed evaluation are different observations. Passing report accuracy cannot
close a delivery objective.

## Contract and evidence

`rings.start` defaults to `kind=delivery`; use `kind=assessment` only for an actual
assessment request. The native original source, interpretation, constraints,
acceptance and content-hashed referenced plan remain recorded. GM can add
`goal_requirement` records, never remove or weaken them. Final review invitations
include the original objective and current requirements, not only GM's selected
artifact. Reviews remain advisory, not a unanimity gate.

Declare `goal_candidate({identity,rationale})` before checking a frozen candidate.
Preserve old candidates and name a successor when a repair changes the product.
Use the same exact final integration identity in evidence, reviews and accept.
Evidence `claims` bind `requirement`, its `version`, `candidate`, and `purpose`
(`behavior`, `assessment`, or `report`). A passing repaired behavior lists exact
prior negative evidence IDs in `resolves`; those records remain unchanged.
Candidate renaming cannot remove unresolved negatives. The engine checks these
relationships, not the semantic truth of arbitrary prose: actual checks and
source-grounded review are still required.

An assessment-only goal cannot acquire a mandatory product-conformance gate
through GM decomposition, including through an optional/transitive dependency.
Required outcomes must describe completion and accuracy of the assessment, not
successful subject behavior. Determining whether a test passes is not a demand
to repair the tested product. Delivery goals keep their behavioral requirements.

For a requested assessment, record a failing product check as `result=fail` with
`purpose=behavior`, and separately record the supported assessment as
`result=pass` with `purpose=assessment`. A mistaken failed assessment claim can be
corrected through a bounded measurement episode and explicit `resolves` on fresh
supported assessment evidence. The raw failing product observation is never
changed or claimed repaired. Component checks may omit goal claims until GM has
registered their successor; they cannot close the root goal.

Only a newly unmet applicable requirement wakes GM and invalidates its review
opportunities. Repeated observations of an already-known failure stay recorded
without creating a notification/review feedback loop. Exact negative-evidence
resolution remains mandatory at acceptance.

An approval requirement links a registered human decision/version. Its native
question must name the complete candidate, and its answer must be exactly
`Approve <candidate>`. GM decisions, unrelated human answers and council review
cannot substitute. Do not invent an approval gate where the objective has none.

## Recovery and waiting

Use `goal_recovery(action=begin)` for a concrete defect, measurement ambiguity or
known setup failure. Record the requirement, hypothesis, changed approach and
expected distinguishing result. Reuse normal assignments, rework, supersession
and Wizard investigations. Finish the episode with fresh evidence, an explained
progress judgment and no running dependent assignment. Default limits are three
episodes per requirement, twelve per goal and fresh Wizard diagnosis after two
consecutive nonprogress episodes. Assignment/candidate renaming and corrections
do not reset accumulated episodes. Repair writes, new repair assignments and rework
after an observed failure require an admitted episode; repaired evidence cannot
resolve a negative observation without that prior recovery record. A human may change finite limits only while
stopped using `/rings-goal-policy` with JSON
`{perRequirement,total,nonprogress,reason}`. These are engineering defaults, not a
promise that every objective can be repaired within those limits.

`goal_wait` records a human, external, authorization or unknown-effect dependency,
its owner, condition and reason. Assignments declare `requirements` (default:
`["objective"]`); independent requirements can continue. Human/authorization waits
must name the exact human `decision` reference and require its matching new native
receipt to wake. External waits need fresh evidence of their stated condition.
Unknown effects require native reconciliation, never automatic replay; original
human may then use `/rings-goal-reconcile` with `{requirement,reason}` while
stopped and quiescent. Waiting and exhaustion leave the goal unfinished. Neither
uses final acceptance to stop scheduling. Explicit Stop/resume remains separate.

A worker's no-edit verification assignment is binding on that worker. GM may
commission a separate authorized repair; its temporary verification plan is not
an additional human prohibition. Actual human/native restrictions remain binding.

## History and existing councils

Historical workflow schema 1 and event prefixes remain readable. The store writer
epoch is 2, independent of historical event schema. New stores use epoch 2.
Existing stores require explicit upgrade after all councils in that store are
stopped/closed and native admissions are settled. Old binaries reject the new
store epoch; writer triggers also fence already-open old connections. A plugin
scope must still be finalized before a live upgrade. Do not run an old binary
against upgraded state or restore a backup over subsequent work.

`/rings-upgrade` adds the goal contract to an original stopped council without
resume. Historical evidence remains supporting history until applicability is
established. `/rings-goal-amend` takes
`{requirement,text,criterion,required}` from the original human while stopped; it
records an explicit correction, invalidates affected work and retains prior
sources. GM has no equivalent criterion-weakening operation.

For a prematurely closed council, original human may use `/rings-recover REASON`.
It verifies history and native quiescence, preserves the old closure and accepted
report, appends a new objective revision, keeps actors/native sessions/decisions,
and leaves the continuation **stopped**. Duplicate recovery does not create a
second continuation. Inspect current requirements and pending human instructions
before explicit `/rings-resume`. Installation never invokes these commands on an
existing council automatically.

Use a consistent backup and a private-copy rehearsal first. After migration or
new execution, rollback requires a reconciled package/state pair; never silently
discard new work. Runtime health and goal fulfillment are reported separately.
