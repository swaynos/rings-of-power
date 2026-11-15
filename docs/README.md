# Documentation map

Read the [architecture](architecture.md), then the
[contracts](contracts.md) and [execution rules](execution.md). Use
[persistence](persistence.md) for record ownership and update coordination.
Use [runtime](runtime.md) for integration requirements and
[verification](verification.md) for acceptance scenarios. The
[roadmap](roadmap.md) defines implementation stages.
The [implementation status](implementation-status.md) identifies preview
features and known gaps.

The [glossary](glossary.md) defines project terms. The
[writing guide](writing-guide.md) defines the house style. The
[references](references.md) record source status. The
[original architecture](reference/original-architecture.md) is preserved
without edits.

## Authority and notation

The original architecture is the design source. This maintained specification
is the implementation reference. If a clarification changes the design, record
the decision before implementation.

Requirements use stable identifiers and MUST, SHOULD, or MAY as defined in the
writing guide. Each requirement has one authoritative definition. Scenarios in
the verification document reference requirements. Explanatory text and examples
are not requirements by themselves.

A **design choice** is a selected approach with a reason. An **assumption**
needs evidence. An **open question** needs a decision. A **reference** supplies
supporting or historical information. None is evidence of implemented behavior.

## Source coverage

| Source section | Maintained coverage |
|---|---|
| 1. Purpose and governing thesis | [Architecture](architecture.md#purpose-and-boundaries), [verification](verification.md#comparative-evaluation) |
| 2. Theme and limits | [Architecture](architecture.md#roles-and-authority) |
| 3. Architecture | [Architecture](architecture.md#system-parts) |
| 4. Model assignments and routing | [Runtime](runtime.md#models-and-routing) |
| 5. Ring responsibilities | [Architecture](architecture.md#roles-and-authority) |
| 6. Context discipline | [Architecture](architecture.md#context-and-trust) |
| 7. Communication standard | [Writing guide](writing-guide.md) |
| 8. Assignment and result contracts | [Contracts](contracts.md#messages) |
| 9. Durable state and lifecycle | [Contracts](contracts.md#records), [persistence](persistence.md), [execution](execution.md#lifecycle) |
| 10. Parallel work and verification | [Execution](execution.md#ownership-and-integration), [verification](verification.md) |
| 11. Cost, retries, and cancellation | [Execution](execution.md#budgets), [execution](execution.md#failure-and-recovery) |
| 12. OpenCode requirements | [Runtime](runtime.md) |
| 13. Build and validation sequence | [Roadmap](roadmap.md) |
| 14. Readiness criteria | [Verification](verification.md#readiness) |

The maintained documents clarify attempt state, uncertain outcomes, and evidence
invalidation. These clarifications make the source design testable. They do not
claim that OpenCode already supplies the required enforcement.

The maintained specification replaces the source document's separate
transactional-store proposal. It uses OpenCode-managed persistence and local
update coordination. The preserved source remains unchanged.
