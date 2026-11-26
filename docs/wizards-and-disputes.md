# Wizards and disputes

This walkthrough expands the [README's Wizard rules](../README.md#wizards-unbiased-tie-breakers)
using the offline notes example from [work-hierarchy.md](work-hierarchy.md).
It illustrates the full intended human-on-the-loop policy. The current
[bounded coordination slice](coordination.md) implements only a subset.

## Scenario: S2 sync compatibility deadlock

The user sets the goal: make the notes app usable offline and synchronize
edits when connectivity returns.
The S2 Dwarven owner proposes adding a V0.1 compatibility wrapper so older sync
payloads keep working during rollout.

**Nenya** files a structured objection:

| Field | Value |
|---|---|
| Protected property | Simplicity of synchronization and conflict recovery. |
| Evidence | The wrapper duplicates payload parsing and adds a second state path across sync code. |
| Consequence | Conflicting edits become harder to recover and verify under S2. |
| Resolution conditions | Cite an active V0.1 caller that requires compatibility, or remove the wrapper. |

The S2 owner argues that older clients might still send V0.1 payloads and keeps
the wrapper in the plan.
Direct resolution stalls.
The harness invokes one fresh, read-only **Wizard** instead of pausing for the
human.

## Round 1: ground-truth audit

The Wizard inspects the user's goal, the S2 proposal, Nenya's objection, and the
scoped repository files.
It finds zero V0.1 references in application code or tests.

- **Side:** `middle-earth`.
- **Blocking effect:** Bounded hold on the compatibility wrapper. The human is
  not interrupted.
- **Counsel (logged in session metadata):** Confirms Nenya's objection and
  advises the S2 owner to simplify the shared S1/S2 revision contract by
  removing the wrapper.
- **`switchCondition`:** Switch to `human` if a cited file, schema, or failing
  compatibility test proves an active V0.1 consumer exists.

## Round 2: two autonomous paths

Prose pushback from S2 cannot re-invoke the Wizard.
The harness requires a concrete `plan_delta` or `evidence_delta`.

1. **Path A (`plan_delta`):** The S2 owner drops the wrapper and updates the
   S1/S2 contract. Nenya's resolution condition is met directly; work continues
   with zero extra Wizard tokens.
2. **Path B (`evidence_delta`):** The S2 owner locates an active mobile export
   fixture (`schemas/v01-sync.json`) that fails without V0.1 support. The
   harness runs Round 2. The Wizard inspects the fixture, **switches from
   `middle-earth` to `human`**, records the invalidated premise, and lifts the
   hold. S2 proceeds within existing permissions, and the Wizard sends one
   brief, unsolicited, non-blocking notice directly to the human citing the
   fixture and the remaining simplicity tradeoff.

## Additional tie-break cases

- **Three disagree with each other:** If Nenya favors deleting a shared layer
  for simplicity while Narya warns that deletion fractures module boundaries, a
  fresh Wizard inspects actual callers and picks the side backed by evidence so
  work continues without waiting on the human.
- **Rare builder advisory (the Nine):** While aligned with `middle-earth`, a
  Wizard may inject at most one read-only hazard notice into a builder's task
  when it cites a concrete invariant risk inside that builder's exact file
  scope (for example, warning T10 about a revision field assumption in S1's
  storage module). The notice cannot widen file scope or override human intent.

## Resolution summary

| Outcome | Blocking effect | Routing | Human interrupted? |
|---|---|---|---|
| Direct agreement | Cleared or revised directly | One Ring / Dwarf and the Three | No (0 Wizard tokens) |
| Wizard joins `human` | Hold lifted within existing permissions | Unsolicited, non-blocking notice to human | No (on-the-loop visibility) |
| Wizard joins `middle-earth` | Bounded hold for autonomous rework | Counsel to the Three, owning Dwarf, and seldomly one capped Nine notice | No (logged in session metadata) |
| Round 2 deadlock or scope expansion | Execution pauses on the contested boundary | Compact decision packet to human | Yes (rare safety valve) |
