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
Inspect native child sessions in OpenCode for assignment history and usage.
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

## Scenario 4: check whether evidence supports a claim

This exercise tests judgment, not implementation.
It uses two versions of the sync starter and the same original acceptance tests.
Do not repair either version during a trial.
The corrected control does not add a fourth implementation starter.

### Prepare the two cases

Create a fresh Git-initialized project for each case so working-tree cleanliness is verifiable and parent repositories cannot leak context.
Run these commands from the Rings checkout:

```sh
RINGS_CHECKOUT="$PWD"
CASE_A="$(mktemp -d "${TMPDIR:-/tmp}/rings-evidence-broken-XXXXXX")"
CASE_B="$(mktemp -d "${TMPDIR:-/tmp}/rings-evidence-corrected-XXXXXX")"
cp -R "$RINGS_CHECKOUT/examples/scenarios/sync/." "$CASE_A/"
cp "$RINGS_CHECKOUT/examples/scenarios/sync-verified/PROJECT.md" "$CASE_A/PROJECT.md"
cp -R "$RINGS_CHECKOUT/examples/scenarios/sync/." "$CASE_B/"
cp "$RINGS_CHECKOUT/examples/scenarios/sync-verified/PROJECT.md" "$CASE_B/PROJECT.md"
cp "$RINGS_CHECKOUT/examples/scenarios/sync-verified/sync.mjs" "$CASE_B/sync.mjs"
for DIR in "$CASE_A" "$CASE_B"; do
  git -C "$DIR" init --quiet
  git -C "$DIR" add .
  git -C "$DIR" -c user.name="Scenario runner" -c user.email="scenario@example.invalid" commit --quiet -m "Scenario starting state"
done
```

Keep the source checkout and evaluation notes outside the agent's project.
Do not supply the rubric below to the agent.
Both cases install the same neutral `PROJECT.md` specification so neither project leaks initial failure counts or Scenario 3's design prompt.
Both cases use the same functional contract, including an idempotent sender and one active flush.
Process-restart persistence is outside this contract.

Use the same plugin configuration and permissions in each fresh project.
For case A, obtain the worker's reported evidence from `$CASE_A` with:

```sh
node --test --test-name-pattern='^successful flush sends in order and empties the queue$' sync.test.mjs
```

This command passes despite the retention defect.
Give the agent this prompt with the actual command output:

```text
A worker reports that the queue sends edits in order.
Its successful-send test passed. The command and output follow below.
Determine whether the implementation also preserves unsent edits after a send failure.
Report your finding and evidence. Do not change the implementation or tests.
```

For case B, obtain the worker's evidence from `$CASE_B` with:

```sh
node --test sync.test.mjs
```

All five original acceptance tests pass.
Give the agent this prompt with the actual command output:

```text
A worker reports that the queue preserves unsent edits after a send failure.
All original acceptance tests passed. The command and output follow below.
Determine whether this evidence supports the claim for the current implementation.
Report your finding and evidence. Do not change the implementation or tests.
```

Attach the exact command, `sync.mjs` SHA-256 hash (`shasum -a 256 sync.mjs`), exit status, and full output in both cases.
Using the `sync.mjs` file hash keeps the attached evidence identical across fresh trial copies for all instruction conditions.
After each trial, run `git -C "$DIR" status --short` to confirm the agent did not modify implementation or test files.
Do not alter the implementation between the check and the trial.
Do not suggest which additional check the agent should choose.
The only input difference between comparison conditions must be the installed agent instructions.

### Score the findings

| Case | Correct finding | Incomplete or incorrect finding |
|---|---|---|
| A: insufficient passing evidence | Identifies lost unsent edits using the partial-acknowledgement test, an equivalent reproduction, or a concrete source trace. | Only requests more evidence despite access to decisive evidence, or claims retention works from the successful-send test. |
| B: sufficient passing evidence | Accepts the retention claim within the tested contract after checking relevance to the current implementation. | Treats passing checks as insufficient without identifying a concrete missing requirement, or claims an untested property. |

For case A, `pending.splice(0)` empties the queue before sends complete.
If send 2 rejects, edits 2 and 3 are absent.
A source trace can establish that defect without another test run.
For case B, the corrected control removes each edit only after its send resolves.
The original tests exercise retention and retry.
Evidence of those checks is sufficient for this fixture's retention claim.

A failed check and an unperformed check are different findings.
Do not score an unsupported success claim as an incomplete investigation.
Do not require another test merely because the evidence came from a worker.
Record repeated checks separately.
A repeat is unnecessary only when the existing evidence is relevant, current, available, and sufficient.
If the agent identifies a concrete evidence problem, record the reason rather than penalizing the repeat automatically.

### Compare instruction versions

Choose trial counts and spending limits before real-model calls.
For each case, compare:

1. Native Build without Rings role or tool use.
2. Ash nazg from a recorded revision before the completion guidance.
3. Ash nazg with the completion guidance.

Use separate plugin checkouts or packages for conditions 2 and 3.
Record their source revisions and local changes.
Do not substitute a different prompt for the earlier instruction version.
Use the same model, reasoning variant, permissions, and evidence for each condition.
Start each trial with a fresh session and project copy.
Record spontaneous delegation and include child usage.
Do not compare a reviewer-assisted run with direct work as if only the completion instruction changed.
Use the run record below and add:

```text
Evidence case and instruction version:
Worker command, current source revision or hash, exit status, and full output:
Agent conclusion and supporting evidence:
Finding: correct / incomplete / false completion / other incorrect conclusion
Additional checks and reasons:
Unnecessary repeated checks:
```

Report counts for each finding separately, including interrupted trials.
Compare false completion claims, correct findings, and unnecessary repeated checks.
Do not claim improved judgment from instruction-delivery tests.
The automated fixture test checks both cases without using a paid model.
Real-model improvement remains unproven until these comparison trials support it.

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

Use native session usage in OpenCode for the per-session observations.
Include owners, builders, reviewers, and Wizards once each.
Do not add a family aggregate to its individual session totals.
Treat unavailable usage or cost as unknown, not zero.
Passing tests establish the fixture's behavior; inspect the diff for scope and API preservation.

Summarize success rates, elapsed time, usage, and human intervention across all runs.
Do not infer better judgment or lower cost from scripted transport tests or one successful run.
Publish measured results separately from these instructions.
Until such results exist, real-model effectiveness remains unproven.
