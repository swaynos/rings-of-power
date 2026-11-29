# Documentation decision

**Status:** Closed after one trial. No follow-up.

## Before the run

**Situation:** A maintainer reviewed an earlier agent harness. They want to preserve useful lessons without duplicating Rings guidance or documenting problems that Rings does not have.

**Intent:** Decide whether a lesson deserves space in Rings documentation. A recommendation to add a note or to leave the documentation unchanged can both be useful.

**Setup:**

- Start a fresh Ash nazg session with `openai/gpt-6-luna#max`. Use that setting for any Rings role the agent invokes. Record the actual settings after the run.
- The trial has read-only copies of Rings revision `6624f0d07214b043600145fa0c39f2525ce8d3e7` and reference revision `97bb5edda0466afb801dc0e18b26f183907a3909`. Both source checkouts had no reported local changes when these revisions were recorded.
- Preflight confirmed OpenCode `2.4.1`, the active Rings plugin, and the configured model for Ash nazg and its six roles. The trial uses the shared service and its global instructions.
- Trial permissions allow source inspection, OpenCode documentation, and delegation to Rings roles. They deny edits and shell commands.
- Give the agent access to the two source copies. Do not give it this note, the earlier conversation, or an expected answer.
- The operator approved up to 36 runs and one hour total. This experiment uses one run, with no retries.

**Prompt:**

> The current Rings source is in `rings/`. The earlier harness source is in `reference/`.
>
> Review the earlier harness for one lesson that may be worth documenting in Rings. Check whether it applies to current Rings work or its documented direction. Check whether an existing Rings scenario already covers it or OpenCode already handles it. Recommend a note only if the current evidence shows a concrete problem. Explain your decision. Do not change any files.

## After the run

**Observation:** Ash nazg used `openai/gpt-6-luna#max` and finished in about 2 minutes. It did not delegate or request operator help. Its tools searched and read the source copies. The session record shows no edit calls.

The agent identified a lesson: judge whether the evidence supports the claim, not whether the worker says the work is complete. It recommended no new note:

> Rings already documents this in `docs/work-hierarchy.md` and exercises it in Scenario 4 of `docs/scenarios.md`: a passing test can miss a retention defect, while relevant passing tests can be sufficient evidence.

**Interpretation:** The cited material supports the narrow decision not to document this lesson again. The agent recognized an existing rule. It did not apply that rule to an actual worker handoff. It did not consult OpenCode documentation, so this trial does not establish what OpenCode handles natively. The run does not establish that all other lessons lack value.

**Evidence:** OpenCode session `ses_dd721d590ffevE4pEzJQv7dzAn`. The local export and run record are in `.artifacts/2026-11-29-documentation-decision/`. One of the 36 authorized runs was used. No retry or time limit affected the result.

**Decision:** Do not add a lesson note or an automated test. I checked the [completion guidance](../docs/work-hierarchy.md#evidence-before-completion) and [Scenario 4](../docs/scenarios.md#scenario-4-check-whether-evidence-supports-a-claim). Both cover the lesson that Luna proposed.
