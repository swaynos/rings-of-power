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
Resolution matches the negative observation's requirement, version and claim
purpose, not a different purpose merely because it is the requirement's mandatory
outcome. A supplemental subject-behavior finding under an assessment requirement
can therefore be explicitly corrected by fresh behavior evidence on a registered
successor; it cannot satisfy the separate required assessment. An accurate
assessment/report cannot resolve a behavior failure. A scope mismatch is not a
cross-candidate restriction and must not be waived as a reviewer tradeoff.
Candidate renaming cannot remove unresolved negatives. The engine checks these
relationships, not the semantic truth of arbitrary prose: actual checks and
source-grounded review are still required.

An assessment-only goal cannot acquire a mandatory product-conformance gate
through GM decomposition, including through an optional/transitive dependency.
Required outcomes must describe completion and accuracy of the assessment, not
successful subject behavior. Conversely, a delivery plan that requires a
prescribed checker to **pass** needs a behavioral conformance requirement;
accurately executing/reporting that checker is a separate assessment.
Determining whether a test passes is not a demand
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
progress judgment and no running dependent assignment. Component evidence without
goal claims is supporting history and cannot finish a requirement's episode.
After accepting the component, GM makes a fresh permitted requirement-bound
observation for the current candidate; a repaired passing claim names exact
prior negative IDs in `resolves`. Finish that same episode with the fresh IDs
and an honest progress judgment, including nonprogress. Finish requires a
declared current candidate; older-candidate evidence cannot finish even a
nonprogress episode. A `progress=true` claim needs the requirement's required
purpose. Honest `progress=false` diagnosis/report evidence may retain its actual
purpose on the current candidate, without satisfying required behavior. A known validator
refusal is neither an unknown operation nor permission to relabel old evidence,
start a replacement episode or ask the human. Independent work can continue.
Default limits are three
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

The human recovery, upgrade, and unknown-wait reconciliation commands use the
native coordinator's bounded positive join when busy timestamps are stale. They
inspect registered actors and retained orphan observations under an admission
fence, then recheck the unchanged workflow and released admission before their
transaction. A timeout, newer busy epoch, changed workflow/lease, unconfirmed
effect, or pending admission still refuses recovery. No timestamp is rewritten,
no operation is replayed, and no model is woken by these commands.

Use a consistent backup and a private-copy rehearsal first. After migration or
new execution, rollback requires a reconciled package/state pair; never silently
discard new work. Runtime health and goal fulfillment are reported separately.


## Continuity after an accepted plan

A planning-only assessment can legitimately close. A separately activated native
`/goal` is a new authorization, not permission to reopen that council. The
original human-facing root uses the direct `rings_handoff` adapter when offered:
it verifies the built-in `opencode.goal` RPC, captures the activation durably,
and creates exactly one linked execution council. Quoted commands, participant
messages and synthetic-message metadata do not establish authority. Deployment
does not adopt old live goals or start their execution.

The handoff capsule preserves the complete predecessor, accepted plan text,
source references and hashes, candidate history, settled decision versions,
failures and outstanding work. Original native participants remain in their
closed predecessor. Only the root's current route changes atomically; scope
audits of retained ancestors cannot take it back. A duplicate activation
returns the same execution. Unknown admissions are reconciled, never restarted.
The capsule is bounded and cannot silently truncate a full plan.

Native Plan mode, explicit Stop, human pause and native permission policies
remain binding.
A native agent-mode selection can wake a durably prepared, still-active native
goal exactly once under the same root, without another user prompt. The wake
has a deterministic native ID and a stored intent before delivery; an unknown
receipt is inspected, never automatically replayed. This does not resume a
paused native goal or a stopped council, and does not switch modes itself. The adapter cannot promote a Plan session or resume a stopped
council. An already-failed delivery is not a planning handoff: retain its
history and use the existing original-human recovery path. Any writer upgrade
still requires all stored councils to be stopped/closed, positively joined and
free of active leases or unknown effects.

## Sauron owns idle delivery

At an actual native coordinator idle event, Rings checks the outstanding goal.
It provides one durable, actionable notice for the current material state:
admit an existing dispatch, accept/rework a reported outcome, adopt a Wizard's
findings, diagnose an unmet gate, or verify integrated acceptance. Status,
transport receipts and unchanged idle turns do not count as progress and do
not generate repeated calls.

If an observed failure or an actual delegated uncertainty remains unanswered
after that notice, the runtime may prepare one bounded read-only Wizard
assignment through the existing investigation and dispatch machinery. Sauron
must admit it under native permissions, accept its current evidence and adopt
its disposition. This is a factual investigation, not an invented dispute or
a request for human permission. A bare initial idle turn is not a defect and
does not manufacture an investigation.

An honest wait affects dependent work, not independent requirements. An optional
wait cannot mask the original goal. A reserved human approval is never
delegated to a Wizard. Stop, pending original-human input, unknown native
effects and budget exhaustion fence automatic progression. The three/twelve
episode limits remain cumulative; after two consecutive nonprogress episodes,
the fresh accepted and adopted diagnosis must match the exact requirement,
version and current candidate. An unrelated Wizard report cannot unlock retry.


### Plans written after council startup and native compaction

Native `session.context` is an active window, not the complete native archive.
A plan authored after its planning council started may exist only in later
native messages. Before native compaction, Rings retains original-root message
text in durable plugin storage, scoped to its exact root and directory with
per-fragment content hashes. Multiple compactions merge immutable fragments;
neither a lossy summary nor a plugin/SDK scope reload can replace the original
plan. Handoff and initial activation merge that retained source with the current
native window before constructing their durable objective references.

This is source retention, not execution authority: it never activates a goal,
reopens a planning council, resumes Stop/Plan or grants approval. Native RPC
verification is still required for linked delivery. Retention is bounded to
2 MiB and 4,096 references per original root. Invalid hashes, root/location
mismatches or exceeded bounds fail closed before compaction or handoff; no full
plan is silently truncated. Earlier uncaptured native archives remain original
source evidence, not permission to reconstruct or invent a missing plan.

### Large read-only status

Large workflow status is explicitly summarized instead of overflowing the native tool response. Retrieve lossless JSON text pages with `section`, optional record `id`, `offset`, and `limit` (1–4096). Continue at `nextOffset` until null, passing the first page's `sha256` as `expectedSHA256` so a changed record is refused rather than combined into an inconsistent snapshot. A changed status record permits restarting only that read; it never authorizes replay of execution. Both `rings.status` and direct `rings_control(action="status")` support these selectors, including while stopped. No filesystem cache read, broader permission, resume, replay, or repeated plan paste is necessary. A summary is not artifact verification; inspect the full relevant records and their evidence limits.
