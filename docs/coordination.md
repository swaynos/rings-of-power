# Coordination contract

For authoritative versioned decisions, dependent-work gates and same-session
upgrade, also read [autonomous decisions and recovery](autonomous-council.md).

The human owns the objective. One original Ash-nazg session receives it.
A separate persistent Game Master coordinates work. The engine controls recorded transitions.

## State and native admission

A SQLite transaction commits the projection, ordered event, operation ID, and outbound messages. Replay checks sequence and invariants. No prose result can replace a typed transition.

Each outbound message has one stable native ID and an immutable payload. `contentHash` covers its ID, native ID, sender, recipient, kind, text, objective revision, generation, and reference. Delivery state and errors can change; payload changes under that ID cannot. Retries reuse the same payload and ID.

Local nonreentrant admission and renewable database leases serialize native admission. SQLite is not a transaction with native execution. Record intent before admission, then record the observed outcome. Unknown creation is not failure or permission to retry. A persistent actor has at most one pending, starting, or uncertain creation. Further prompts queue for that actor.

Native observations and cancellation obligations survive Stop. A discovered child must be recorded before interruption. An interruption receipt is not proof of quiescence. Keep obligations open until native idle state and relevant admission fences are confirmed.

## Review opportunities

The Game Master creates plan, change, and acceptance milestones. Each invites all Three. Current plan opportunities must exist before dispatching work or creating another milestone. All current outcomes must be accepted before acceptance opportunities are created. Pending current opportunities must be answered or explicitly classified before final acceptance.

Initial deadlines bound notification failure. Verified native prompt or synthetic-message admission calls internal `markNotified` and starts the full response window. A late verified admission can reopen an unavailable opportunity for a full window, unless it is already answered or stale.

- `unavailable`: notification was not admitted or could not be confirmed under the bounded policy.
- `missing`: notification was admitted, but no response arrived before expiry.

Neither state means agreement. Concern dispositions have a separate notification deadline and a response window that starts on verified admission. Explicit unavailable participation can be reported as a limit; a reviewer does not have a veto. Unresolved concerns are not silently discarded. Release effectiveness gates separately require actual participation from all Three; bounded unavailable process closure does not satisfy those gates.

## Outcomes and evidence

Assignment authority requires a current eligible caller and eligible owner ancestry. Dependencies must be current and accepted. Child write scope must fit the owner's declared paths. Repository-root declarations and unrelated concurrent overlap are rejected. Darwin/Windows comparison uses conservative case folding and Unicode NFC without changing declared spelling; Linux comparison stays exact. Symlink aliases are outside this lexical coordination guarantee. Rework reacquires the same exclusion.

Assignment acceptance selects current passing evidence. Explicit rework requires observations after its rework barrier. Earlier ordinary evidence and retained clones do not satisfy it. Rework, a new assignment, or an explicit material-change milestone makes prior acceptance reviews stale. The next acceptance milestone needs a fresh artifact revision key and new opportunities for all Three.

A bounded correction retains only eligible, immediately previous, explicitly unaffected outcomes. Retention is closed over ownership and dependencies: a descendant or dependent cannot remain current when its required ancestor or dependency is invalidated. Historical stale assignments are not promoted.

Retained evidence is a new applicability record linked by `retainedFrom`. The original observation, revision, and observation sequence remain unchanged. Applicability names the human correction and assignment. This is not a new check or fresh integrated proof.

Final integrated evidence must include an original current observation after the latest assignment mutation, including assignment acceptance and rework. Reuse the same exact artifact revision key for integrated evidence, acceptance reviews, and final acceptance.

## Human control and closure

Durable human admission records preserve original input. Only original Ash-nazg classifies it. Pending classification suspends new commitments and managed native admission. A material correction advances the objective revision and invalidates affected work and old reviews. Classification does not authorize resume.

Stop advances the generation before interruption. A possibly admitted creation remains uncertain. Only explicit human resume can leave the stopped lifecycle, after obligations are reconciled.

Closure requires accepted current outcomes, passing fresh integrated evidence, review opportunities, disposed concerns, confirmed cancellation, and native quiescence. No sending delivery may remain. Pending messages to cancellation targets require reconciliation. Other redundant pending non-acceptance messages are cancelled atomically at closure and listed in the acceptance notice.

Accepted assignments and accepted evidence do not change after closure. Late reports are separate historical observations in `lateReports`; they cannot resume work or replace accepted evidence. Some summary views do not expose every stored late observation.
