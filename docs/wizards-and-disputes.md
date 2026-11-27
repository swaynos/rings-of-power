# Wizards and disputes

This walkthrough uses the offline notes example from
[work-hierarchy.md](work-hierarchy.md). It illustrates advisory disagreement,
not a blocking policy.

## Scenario

The user wants offline notes with reliable synchronization after reconnection.
An owner proposes a compatibility wrapper for V0.1 synchronization payloads.

Nenya identifies a concern:

| Item | Finding |
|---|---|
| Valuable property | Simple synchronization and understandable conflict recovery. |
| Evidence | The wrapper duplicates parsing and introduces another state path. |
| Consequence | Recovery becomes harder to reason about and test. |
| Possible resolution | Find an active V0.1 caller, or remove the wrapper. |

The owner thinks older clients might still need the wrapper.
A fresh Wizard can investigate that disputed assumption.

## Investigation

The Wizard reads callers, schemas, tests, and relevant history.
It can use native investigation tools and checks.
Suppose it finds no active V0.1 consumer.

Its recommendation is to remove the wrapper.
It explains the evidence and states that proof of an active V0.1 consumer would
change the recommendation.

No tool is blocked. No human approval is required merely because agents disagree.

## Revised evidence

The owner can accept the recommendation and simplify the implementation.
It can also investigate further.

Suppose it finds an active mobile export fixture that needs V0.1 support.
A new Wizard investigation can examine that evidence and recommend a smaller
compatibility path. Record which earlier assumption was invalidated when
commissioning follow-up work or reviews.

Useful re-evaluation comes from a test result, a newly found caller, or a
meaningful plan revision.

## Human involvement

Ask the human if the decision is a product tradeoff the agents cannot determine.
For example, removing support for an active client may require the user's
judgment. Do not ask the human to approve each routine implementation revision.

Nenya, Vilya, and Narya can disagree. Their purposes differ.
A Wizard adds independent investigation; it does not gain authority over
permissions, file access, or user intent.

See [coordination](coordination.md) for tools and reviewer lifetimes.
