# Typed tools and recovery interfaces

State-changing tools use the `rings` namespace. Identity and role checks derive from the calling native session, not an actor name supplied by the model. The source definitions are in `src/plugin.ts`, `src/engine.ts`, and `src/schema.ts`.

- `decision_open`, `decision_resolve`, `decision_reopen`: GM-owned versioned decision lifecycle.
- `decision_ask`: direct native Ash-only question for one registered human-owned decision; structured native answer provenance is stored automatically.
- `investigate`: direct GM intake of a concrete execution ambiguity/dispute for a fresh Wizard.
- `supersede`: preserve an unsuccessful quiescent assignment while linking its obligation to a current replacement.
- `start`: create one workflow from original human input in the original Ash-nazg session.
- `status`: read current coordination records without dispatch or resume.
- `human_input`: classify a pending original source as conversation or correction. Corrections name affected assignments, or `[*]` for conservative invalidation.
- `continue`: admit safe pending dispatches owned by this registered parent in an active workflow. It never clears Stop or retries an uncertain start.
- `plan`: create all Three opportunities for plan, material change, or integrated acceptance. Existing current plan opportunities are required before other milestones. Acceptance opportunities require all current outcomes to be accepted; a change milestone stales previous acceptance reviews.
- `message`: send an attributed internal message within role routing and commitment gates.
- `assign`: declare an owner, worker, or Wizard outcome, current accepted dependencies, and relative write paths. A new assignment stales previous acceptance reviews.
- `evidence`: record an observed check, artifact identity, result, exercised behavior, and limits. It is actor-reported evidence, not independent acceptance.
- `result`: report a running or blocked assignment. It does not accept the outcome. Keep failing baselines in records and report text, but select current passing IDs for acceptance. Ineligible or late reports are separate historical observations.
- `accept_assignment`: accept an owned current reported outcome with passing applicable evidence. After rework, observations must be newer than its rework barrier.
- `rework`: request repair of owned current reported or blocked work in its confirmed actor session. It checks owner ancestry and write exclusion, rejects unreconciled dispatch, clears the selected proof, and invalidates prior acceptance reviews.
- `review_result`: answer this perspective's current opportunity. A supported endorsement or scoped no-concern response is valid.
- `concern_response`: give a direct response. Only the author or Game Master can reopen a concern.
- `disposition`: record a reasoned decision and notify the author. It does not grant new permissions.
- `accept`: close the integrated result only after fresh original integrated evidence, accepted outcomes, current Three opportunities, disposed concerns, and native quiescence.

Use one exact artifact revision key across acceptance reviews, integrated evidence identity, and final acceptance. Rework, a new assignment, or a material change needs fresh acceptance opportunities under a new key; repeating the invalidated key is an explicit error, not a request to guess a hash format. The required fresh integrated observation must follow the latest assignment mutation, including acceptance.

Managed participants do not invoke the native subagent tool directly. The adapter records intent and uses the installed native executor. Native permission and depth checks still apply. No model-facing reconciliation or optional-review legacy tool is registered.

## Internal records

`Evidence.sequence` records the original observation point. `Assignment.reworkedAtSequence` fences earlier observations after explicit rework. A derived retained record has `retainedFrom` and `applicability` identifying the human correction and assignment. It preserves the original observation sequence and is not fresh integrated proof.

`Dispatch.observedSessions` records native discoveries even when binding or cancellation is incomplete. Unknown creation remains uncertain. `lateReports` stores historical reports separately from accepted projections.

`Envelope.contentHash` is required. Shared `envelopeContentHash()` hashes the immutable fields: ID, native ID, sender, recipient, kind, text, revision, generation, and reference. State and error updates do not change that hash. Changing payload under a stable native ID is rejected. Old unhashed development records are unsupported, not migrated.

Internal `Engine.markNotified(id, op, reference)` starts the response window only after verified native admission. Review/disposition prompts carry that reference; GM expiry and coordination notices do not masquerade as author notification. Scheduler expiry checks review deadlines and concern notification/response deadlines.

## Human recovery commands

Current candidate source registers `/rings-stop`, `/rings-correct <text>`, `/rings-resume`, and human-only `/rings-reconcile` with JSON fields `dispatch`, `session`, and action `attach` or `terminate`. Reconciliation requires a stopped workflow and verified native evidence; it does not resume work. Final-candidate recovery validation remains required. See `operator-guide.md` for the current source-backed syntax and limits.
