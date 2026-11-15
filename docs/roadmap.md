# Roadmap

The stages define evidence gates, not a commitment to expand agent counts.
Scenario identifiers refer to [verification](verification.md#acceptance-scenarios).

## Stage 1: one complete execution path

**Objective:** Demonstrate direct and delegated work with one active execution
assignment.

**Entry:** Review the specification. Select the initial runtime and connection
for testing. Establish the shared-server boundary and pin versions for the
initial integration. Verify managed storage, coordinator sharing, and native
session mapping before dispatch.

**Deliverables:**

- One Ring profile and one Sol medium worker profile.
- Minimal assignment and result contracts and durable task state.
- OpenCode-managed metadata, shared update coordination, reservations, and
  dispatch intent with an interrupted-dispatch recovery path.
- Explicit effective model selection and usage measurement.
- One artifact acceptance check and delivery record.

**Requirements:** `AUTH-002`, `ARCH-001`, `ARCH-002`, `CON-001`,
`CON-004`, `CTX-001`, `MODEL-001`, `MODEL-002`, `RUN-003`, `VER-001`,
`ARCH-004`, `ARCH-005`, `PERSIST-001`, `STATE-006`, `STATE-007`.

**Exit:** `S01`, `S02`, and `S20` pass with inspectable evidence. The worker receives
the intended context and permissions. The One Ring can also complete a small
task directly.

## Stage 2: failure handling

**Objective:** Prove that failures do not silently become success or duplicate
external actions.

**Entry:** Stage 1 passes.

**Deliverables:** State and event validation, permission controls, budget
reservations, cancellation, stale-result handling, reload handover, and restart
reconciliation. Exercise failed and uncertain writes.

**Requirements:** `AUTH-001`, `AUTH-003`, `ARCH-003`, `CON-002`, `CON-003`,
`REC-001` through `REC-005`, `STATE-001` through `STATE-005`, `BUD-001`
through `BUD-004`, `FAIL-001` through `FAIL-005`, `ROLE-001`, `RUN-001`,
`RUN-002`, `VER-002`, `VER-003`, `VER-005`, `STATE-008`, and `PERSIST-002`
through `PERSIST-011`.

**Exit:** `S03` through `S12`, `S16` through `S18`, and `S21` through `S26`
pass. Cancellation reaches active work and effects are reconciled. A recorded
blocker is not a passing test. Do not expand concurrency until the controls
work.

## Stage 3: selective capabilities

**Objective:** Add capabilities only where evidence supports their value.

**Entry:** Stage 2 passes. Resolve the runtime pin, connection, and isolation
decisions for each added capability.

**Deliverables:** Luna max, on-demand Nenya, Vilya, and Narya profiles; a
workshop for a demonstrated recurring need; Terra medium trials for visual,
interaction, and writing work.

**Requirements:** `ROLE-002`, `ROLE-003`, `CTX-002` through `CTX-004`,
`MODEL-003` through `MODEL-005`, `RUN-004`, `RUN-005`.

**Exit:** `S14` and `S15` pass. Retain each capability only if its benefit
justifies its cost.

## Stage 4: parallelism and routing evaluation

**Objective:** Determine when delegation and parallelism improve outcomes.

**Entry:** Stage 3 passes. Define representative tasks, comparison baselines,
and decision thresholds before trials.

**Deliverables:** Controlled parallel integration, comparable single-agent
trials, cost and quality measurements, and held-out routing evaluation.

**Requirements:** `OWN-001` through `OWN-003`, `VER-004`, `VER-006`,
`VER-007`, and the applicable requirements from prior stages.

**Exit:** `S13` and `S19` pass. Report where delegation helps and where
single-agent execution is preferable. Do not claim routine readiness until all
[readiness criteria](verification.md#readiness) have evidence.

## Open decisions

The human owns decisions that affect authority, material cost, or the goal.
The implementation owner proposes technical choices and supporting evidence.

| Decision | Impact and evidence needed | Owner | Latest stage |
|---|---|---|---|
| OpenCode and plugin version pins | Compatibility; installed-package and integration tests | Implementation owner | Before Stage 1 dispatch |
| Strict or soft budget | Spending exposure; request-boundary and in-flight tests | Human for material cost; implementation owner proposes | Stage 2 |
| External-effect reconciliation | Duplicate-action risk; interrupted-run tests for each effect | Implementation owner; human for unresolved authority | Stage 2 |
| Isolation boundary | Worker access risk; deliberate denial tests | Human for authority; implementation owner proposes | Stage 2 |
| Initial resource limits and thresholds | Cost and capacity; actual connection and task evidence | Human for material cost; implementation owner proposes | Before Stage 1 trials |
| First workshop | Maintenance cost; demonstrated recurring need and reusable assets | Implementation owner | Stage 3 |
| Comparative decision thresholds | Evaluation outcome; baseline variance and human priorities | Human | Before Stage 4 trials |
| Second provider | Model diversity and cost; named model, connection, role, and trials | Human and implementation owner | Deferred extension |
| Metadata layout, coordinator scope, and native record mapping | Consistency; shared-instance and recovery tests | Implementation owner | Before Stage 1 dispatch |
| Artifact identity, metadata retention, export, and deletion | Reproducibility and lifecycle; implementation tests | Implementation owner | Stage 2 |
