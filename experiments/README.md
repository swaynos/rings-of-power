# Experiments

This directory holds field notes from exploratory runs with Rings. Start with a real situation. State what you want the agent’s work to help you do. Do not start with an expected answer or a scoring rule.

Use one dated note per experiment: `YYYY-MM-DD-short-name.md`.

**Before the run**

- Describe the situation and the decision you want to make.
- Record the exact prompt, the source revisions, and relevant local changes.
- Record the agent, model, reasoning variant, permissions, and available context.
- Agree on a spending limit before a run that can use a paid model.

**After the run**

- Describe what happened. Include a concrete example.
- If the operator intervened or checked something, record what they did and why.
- Separate what you observed from what might explain it.
- If you lead the experiment, state your decision and why. Ask the operator only about decisions that require their judgment.
- Record the next step: no follow-up, another run, or a proposed measurement.

Keep observer notes outside the agent’s context during the run. Keep raw transcripts local, for example in the ignored `.artifacts/` directory. Include enough evidence in the finished note for a reader to understand it without opening the session.

Use [evaluation scenarios](../docs/scenarios.md) for exercises with defined checks. If an experiment reveals behavior worth measuring, define the measure after the run. Try it on a fresh case before you adopt it. An experiment does not need to become an automated test.
