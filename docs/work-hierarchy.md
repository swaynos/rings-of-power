# Goals, sub-goals, and tasks

The work hierarchy connects user intent to accountable outcomes and concrete
assignments. This example expands the [README's definitions](../README.md#goals-sub-goals-and-tasks)
and describes the intended architecture.

## Goal

| Source | User objective |
|---|---|
| Explicit user goal | Make the notes app usable without an internet connection, with edits synchronized when connectivity returns. |

Ordinary plain-text prompts supply the goal directly; native `/goal` integration has not been established.
Use `rings-owner` assignments via native `subagent` for independent outcomes. Their task structures
and file lists can change as investigation proceeds.

## Sub-goals

Each sub-goal has a Dwarven owner who retains context across tasks and verifies
the complete outcome.

| ID | Sub-goal | Acceptance criteria |
|---|---|---|
| S1 | Users can access and edit notes offline. | Previously synchronized notes remain available offline. Users can create, edit, and delete notes. Changes survive an application restart. |
| S2 | Reconnection synchronizes changes without silently losing user work. | Pending changes synchronize after reconnection. Interrupted synchronization resumes safely. Conflicting edits remain recoverable and understandable. |

## Tasks

Each assignment gives a builder from the Nine the context, actual user constraints,
and completion criteria it needs.
The table summarizes possible work. It is not an approval checklist.
Independent assignments can start fresh. Rework can keep the same session.

| ID | Sub-goal | Task |
|---|---|---|
| T1 | S1 | Implement local storage for note content and synchronization metadata. |
| T2 | S1 | Persist fetched notes locally and load them when the network is unavailable. |
| T3 | S1 | Persist newly created notes locally before attempting a network request. |
| T4 | S1 | Save edits locally and record changes awaiting synchronization. |
| T5 | S1 | Record offline deletions so notes stay hidden and can later be removed remotely. |
| T6 | S1 | Restore pending changes when the application restarts. |
| T7 | S1 | Verify offline creation, editing, deletion, and restart recovery. |
| T8 | S2 | Agree on the synchronization contract with the S1 owner: note identity, revisions, and deletion records. |
| T9 | S2 | Prevent retried note creation from producing server-side duplicates. |
| T10 | S2 | Upload pending local changes when connectivity returns. |
| T11 | S2 | Fetch remote changes without overwriting unsynchronized local edits. |
| T12 | S2 | Detect conflicting edits using the agreed revision contract. |
| T13 | S2 | Let users inspect conflicting versions and retain either version. |
| T14 | S2 | Show pending, synchronized, and conflicted states in the interface. |
| T15 | S2 | Resume interrupted synchronization without dropping changes or incorrectly replaying completed operations. |
| T16 | S2 | Verify synchronization across devices, conflicting edits, deletions, and interrupted requests. |

## Ownership and completion

Task numbers identify assignments, not execution order.
The owners coordinate dependencies and establish the shared synchronization
contract before builders implement behavior that depends on it.

If every S1 task passes but startup still requires a network request, the sub-goal
remains incomplete. Its owner commissions the missing work and verifies the outcome.
The S2 owner has the same responsibility when integration reveals synchronization
gaps.

The task list is a starting point, not a prediction of everything the work will
require. Owners revise it as they learn.
The One Ring coordinates their outcomes and establishes whether the combined
result satisfies the user's goal.

### Evidence before completion

Before claiming a requirement is met, ask:

> Could this check pass while the required behavior still fails?

If yes, inspect the missing behavior or report it as unverified.
Use relevant existing evidence for the current integrated code.
Do not repeat a sufficient check merely because another agent ran it.

- A worker reports each check command, its pass-fail result, what each check exercised, and any required behavior that remains unverified.
- An owner compares worker evidence with the assigned outcome and requests a check when concrete command results are missing.
- Ash nazg compares the evidence with the user's goal, including during direct work.

For example, the [outbox starter](../examples/scenarios/outbox/PROJECT.md) passes its successful-send test.
That test does not exercise a failed send.
The partial-acknowledgement test exposes lost edits in the same implementation.
The passing result is correct, but it does not establish retention after a failure.

Distinguish three findings in ordinary language:

| Finding | Example |
|---|---|
| Relevant check passed | After send 2 failed, edits 2 and 3 remained. A retry sent both edits. |
| Relevant check failed | After send 2 failed, the queue lost edits 2 and 3. |
| Evidence is insufficient | Successful delivery passed. Retention after a failed send remains unverified. |

These examples are not required report fields.
Missing evidence does not prove a defect.
An observed defect needs repair when repair is part of the assignment.
After repair, repeat the affected check.
If a relevant check cannot run within the user's permissions, report that limit.
Do not expand the user's requirements to investigate unrelated failure conditions.

This guidance adds no tool, approval gate, automatic evaluator, or new reviewer duty.
Instructions cannot guarantee correct model judgment.
The [evidence exercise](scenarios.md#scenario-4-check-whether-evidence-supports-a-claim) separates instruction delivery from real-model evaluation.
