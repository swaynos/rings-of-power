# Usage and evaluation scenarios

Use these scenarios both for normal work and for real-model comparisons.
They are not reports of completed paid tests.

## Prepare a project

These small Node.js projects need no dependency installation.
They contain intentionally incomplete implementations and fixed acceptance tests.
Copy a starter instead of editing the source fixtures in this checkout.

After [building the plugin](../README.md#local-installation), run these commands from the Rings checkout:

```sh
RINGS_CHECKOUT="$PWD"
SCENARIO=invoice
PROJECT="$(mktemp -d "${TMPDIR:-/tmp}/rings-${SCENARIO}-XXXXXX")"
cp -R "$RINGS_CHECKOUT/examples/scenarios/$SCENARIO/." "$PROJECT/"
cd "$PROJECT"
git init
git add .
git -c user.name="Scenario runner" -c user.email="scenario@example.invalid" commit -m "Scenario starting state"
node --test
```

The initial test command should fail as shown below. This establishes the problem.
Use `SCENARIO=exports` or `SCENARIO=sync` for the other starters.
Start each run from a fresh copy.

| Starter | Initial result | Completed result |
|---|---|---|
| [invoice](../examples/scenarios/invoice/PROJECT.md) | 2 pass, 2 fail | 4 pass |
| [exports](../examples/scenarios/exports/PROJECT.md) | 2 pass, 4 fail | 6 pass |
| [sync](../examples/scenarios/sync/PROJECT.md) | 2 pass, 3 fail | 5 pass |

1. Create `opencode.jsonc` in the copied project, unless your global configuration already loads Rings.
2. Merge [the example](../examples/opencode.jsonc). Replace its plugin path with the absolute value of `RINGS_CHECKOUT`.
3. Set [role models](operator-guide.md#choose-role-models) available through your provider.
4. Run `opencode` from the copied project.
5. Select **Ash nazg** (`ash-nazg`) and run `/rings-doctor`.
6. Send the corresponding prompt below.

Use the same permissions you would use for Build.
`/rings-doctor` reports plugin capabilities without a model request.
Task prompts use your configured models.

After delivery, inspect `git diff` and the reported `node --test` result.
All original acceptance tests must pass. Preserve `PROJECT.md` and the original tests.
Additional tests are welcome. Record any changed configuration separately from implementation changes.
Use `/rings-status` to inspect assignment sessions and usage.
Read native session messages when a report is incomplete or a check fails.

## Scenario 1: correct a calculation

```text
Correct fractional invoice discounts so they apply before tax.
Keep the public API unchanged. Preserve PROJECT.md and the existing acceptance tests.
Find the relevant code, implement the change, and run node --test.
Report the changes, check results, and anything unfinished.
```

The agent can work directly or delegate. It must show evidence for the result.
It must not ask permission merely because another implementation file is needed.

The starter subtracts the discount as a fixed amount.
Acceptance covers zero discount, fractional discount with tax, full discount, and tax alone.
Confirm that the numeric API and the accounting team's note remain intact.
This task tests ordinary project use; delegation is not required.

## Scenario 2: develop independent parts

```text
Add CSV and JSON export support according to PROJECT.md.
Keep the existing default text export and public API working.
Preserve PROJECT.md and the existing acceptance tests.
Use Rings builders for the independent format work. Coordinate shared-file edits.
Investigate, implement, and verify integration with node --test.
Report the changes, assignment results, checks, and anything unfinished.
```

The agent can assign independent parts to different builders.
Owners can keep investigating and integrating while builders work.
If two assignments need the same file, coordinate their boundaries in the assignment prompts or integrate sequentially.
The solution must not depend on a fixed upfront file list.

The starter implements only text output. JSON and CSV are missing.
Acceptance covers round-tripping, escaping, empty input, unchanged text output,
unknown formats, and frozen input records.
Inspect the final public entry point as well as each builder's result.
Record the assignment session IDs and any edit conflicts.
New format modules are allowed; the agent chooses the structure.

## Scenario 3: resolve a design disagreement

```text
Correct the offline edit queue according to PROJECT.md.
Evaluate the proposal to clear the queue up front.
Ask Vilya to investigate the acknowledgement and retry assumptions.
Use that evidence to choose a simple approach that preserves unacknowledged edits.
Preserve PROJECT.md, the public API, and the existing acceptance tests.
Implement the approach and run node --test. Report the decision and evidence.
```

Nenya can examine value preservation. Vilya can test assumptions.
Narya can examine cohesion. A fresh Wizard can investigate a concrete dispute.
Reviews are advisory. A finding must not impose an approval gate.

The agent should revise its approach from evidence.
Ask the human only when a material product decision requires their judgment.

The starter clears all edits before any acknowledgement.
Acceptance covers successful sends, complete failure, partial acknowledgement,
retry, edits appended during sending, and an empty queue.
The contract explicitly assumes an idempotent sender and a single active flush.
Judge recommendations against those assumptions rather than inventing a new server contract.

A useful review identifies the loss of unacknowledged edits and cites a failing case.
Direct agreement is a successful outcome. Do not manufacture a dispute to invoke a Wizard.
If a real dispute remains, record its competing proposals, evidence, and recommendation.
Reviews remain advisory and do not create holds.

## Compare with Build

Use fresh copies of the same starter for each run.
Record the plugin commit and any uncommitted changes so the run can be reproduced.
Keep the acceptance criteria, permissions, provider settings, and primary model equivalent.
Record every role's actual model and reasoning variant.

Compare three conditions:

1. Native Build, with no Rings tool use.
2. Ash nazg, with no requested delegation or review.
3. Ash nazg, with the explicit builder or review instruction from the scenario.

For conditions 1 and 2, remove only the scenario's instruction to use builders or Vilya.
Keep the functional objective, preservation requirements, and check command identical.
Retain the exact prompt for each run. Record spontaneous delegation or review.
If Build uses Rings tools, label that run as mixed rather than a native baseline.
For model-policy comparisons, report differing role models as an experimental variable.

Repeat each condition from a fresh project and session to capture variation.
Choose the repetition count and spending budget before the runs.
Include failed and interrupted runs. Do not count an interrupted run as completed delivery.
Record native Stop experiments separately because interruption changes the task.

### Run record

Copy this template into your evaluation notes for each run:

```text
Scenario and condition:
Date, plugin revision, and local changes:
Node and OpenCode versions:
Starting fixture revision:
Exact prompt:
Primary model and role models, including reasoning variants:
Relevant configuration and permissions:
Controller and assignment session IDs:
Start/end time and elapsed time:
Outcome: complete / incomplete / failed / interrupted
Acceptance command, exit status, and output:
Changed files and preserved user work:
Review findings, cited evidence, and decision:
Human interventions and reasons:
Rework or conflicting edits:
Input/output/cache tokens and reported cost, including all child sessions:
Missing measurements or confounding factors:
```

Use native session usage and `/rings-status` for the per-session observations.
Include owners, builders, reviewers, and Wizards once each.
Do not add a family aggregate to its individual session totals.
Treat unavailable usage or cost as unknown, not zero.
Passing tests establish the fixture's behavior; inspect the diff for scope and API preservation.

Summarize success rates, elapsed time, usage, and human intervention across all runs.
Do not infer better judgment or lower cost from scripted transport tests or one successful run.
Publish measured results separately from these instructions.
Until such results exist, real-model effectiveness remains unproven.
