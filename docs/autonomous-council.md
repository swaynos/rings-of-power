# Autonomous decisions and recovery

The Game Master coordinates ordinary judgment and execution. A concrete
unresolved technical ambiguity can go to a fresh Wizard. Only genuinely reserved
human choices and missing human inputs go through original Ash. This does not
grant native permissions or replace explicit human approval.

## Decisions

`rings.decision_open` registers a stable key, owner (`gm`, `wizard`, or `human`),
question, authority rationale, paths, and options. The returned
`decision-<key>` is the shared identity. Reuse it. A renamed key cannot overlap
another decision's protected paths. Semantic equivalence between arbitrary
wording remains a GM responsibility; the engine does not infer it.

GM records ordinary judgment through `decision_resolve`. For a Wizard-owned
decision, use `investigate` with its decision/version, then `assign(role=wizard)`
with the exact returned concern ID. A factual investigation need not fabricate
two opposing advocates. A real dispute still needs a real non-author response.
Accept the investigation, disposition the concern, then resolve the decision.
Reopening requires new evidence or a changed requirement.

Only original Ash can use direct `rings_decision_ask`. It invokes the registered
native question executor, including its native permission/modal checks. Raw
questions are removed from council catalogs and rejected at execution. The
native call's structured answer and identity are persisted, not parsed from
model prose. Claiming a question is atomic; an idempotent return does not
authorize another dialog. One pending/unknown question prevents another.

The ledger stores versions and supersession. Assignments and reviews declare
decision references; protected write paths also infer required references.
Unresolved or obsolete references block dependent creation, execution and
acceptance. Independent work can continue while Ash awaits an answer. The engine
cannot infer undeclared conceptual dependencies from arbitrary prose.

Reopening stales the affected ownership/dependency closure and acceptance
reviews, cancels pending admissions and requests interruption of affected native
work. In-flight effects still require reconciliation. No rollback is implied.
Final integrated evidence must be fresh after decision resolution as well as
assignment acceptance.

## Authority, writes and replacement

Status and each actor digest report effective authority and its owner chain.
A reported child restricts itself, not GM. Use the offered acceptance/rework
operation or report its exact native denial; do not request imaginary authority.

Rework accepts typed `writes` and `decisions` changes. It checks conflicts and
parent containment before mutation, retains scope history, clears selected
evidence and requires new checks. Native rework verifies reporter quiescence.
Instructions alone cannot change write scope.

Native edit permissions enforce recorded assignment paths. Ash and GM route task
edits to an assigned worker instead of racing that worker. This is not an
arbitrary-shell sandbox: shell permissions and explicit session policies still
apply, and actual output changes need verification.

`rings.supersede` records why an unsuccessful quiescent assignment is replaced.
The failure remains unchanged. Its obligation is satisfied only by an accepted,
current replacement, not by declaring the failed attempt passed. Unknown starts,
background work and cancellation obligations must first be reconciled.

## Existing sessions

Schema-1 history remains readable, including mixed snapshot/delta events.
The decisions contract is an optional, versioned extension. Existing councils
require an explicit upgrade; new councils start with the extension.

Before cutover, preserve a consistent SQLite backup, native receipts, selected
package identity and relevant configuration. Stop the original workflow and
verify native quiescence. Select the verified immutable package, then use
`/rings-upgrade` in the original stopped root. It verifies replay matches the
projection and adds the extension without rewriting old events or identities.
Repeated upgrade is idempotent and does not resume.

To import an already answered native question, use:

```
/rings-decision-import {"key":"criterion","message":"<native assistant message ID>","call":"<native call ID>","reason":"Explicit superseding human answer","paths":["docs/protocol.md"]}
```

The command reads the exact native tool receipt from the original root context.
It accepts structured native answers, including persisted answer progress from
an interrupted decision call; it never accepts quoted answer prose. The raw
question/options/answer and source identity are retained. Missing/compacted
receipts, conflicting identities or unknown outcomes remain blocked, not
permission to ask again. An existing unknown decision can be settled only by
its matching receipt. A conflicting resolved answer needs explicit reopening.

The workflow stays stopped. Review current assignments and use normal
supersession/rework under GM after explicit `/rings-resume`. Do not reset the
store, recreate actors or substitute another root. Do not run an older package
against a store that has used the new extension. Rollback requires a consistent
package/state pair and reconciliation of any work since backup.

## Validation scope

Engine regressions cover decision gating, exclusive question admission, native
receipt validation, authority, scope-changing rework, supersession and additive
history upgrade. Native integration fixtures exercise real question dialogs and
GM/Wizard scheduling with a scripted provider. Those establish adapter behavior,
not useful judgment by a paid model. Installed-host and model-trial results must
be recorded separately with the actual tested package and runtime.
