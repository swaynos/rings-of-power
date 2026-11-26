# Implementation status

This is a development build, not an accepted release.
The default workflow supports direct work with one optional worker.
An opt-in vertical slice adds bounded coordination.

## Current scope

The [operator guide](operator-guide.md) defines the current workflow and limits.
The tested SDK contract is OpenCode `2.3.0` with Effect `4.1.0`.
The existing admission policy accepts `>=2.3.0`, including later majors, but
logs a warning outside the tested release. Admission is not compatibility evidence.
Rings uses native sessions, messages, usage, and worker metadata.
It has no separate database, distributed reservation protocol, or automatic replay.
The slice keeps versioned contract/hold/ruling state in OpenCode plugin storage.

The [design intent](../README.md#design-intent-for-agents) defines the Three,
Seven, Nine, abstract Wizard tie-breakers, conflict resolution, and their work
hierarchy as the direction for development.
The [coordination slice](coordination.md) implements one durable owner,
one persistent Nenya reviewer, fresh builders, and up to two fresh Wizard rounds.
It supports direct review resolution, scoped holds, evidence/plan-gated side
switches, and explicit reconciliation of uncertain decisions.
Three distinct reviewers, multiple concurrent owners/builders, capped builder
advisories, full goal acceptance, and native `/goal` integration remain unimplemented.

## Future assessment

Deterministic tests cover custom permission approval/rejection, native edit
denials, Stop, read-only references, stale writes, packed-plugin loading,
direct dispute resolution, two-round rulings, and durable status after host reload.
A lifecycle test confirms that native child completion can wake a stopped parent;
the synchronous flow therefore retains detached sessions with explicit links.

Real-model judgment, usability, token savings, process-loss stop guarantees,
cross-location coordination, and compatibility with later host releases remain
unproven. The package loader test's newer app-version label tests admission only;
its actual runtime dependency is still the pinned SDK.
