# Implementation status

This is a development build, not an accepted release.

Hidden delegation-role discovery is now covered by provider-request assertions,
not only scripted calls with known agent IDs. Ash nazg receives worker, owner,
and Wizard descriptions; owners receive worker descriptions. Rendering does
not request permission, alter models, or bypass native execution checks.
These deterministic checks establish catalog delivery and configured-model
resolution; autonomous role selection remains a separate real-model evaluation.

A bounded live trial on OpenCode `2.4.5` selected one configured Terra owner and
two configured Luna workers from a request that supplied no agent IDs or model
overrides. Both workers read their assigned fixtures, and the coordinator
reported the correct integrated result. The eight-case terminal Stop harness
also passed with provider-request catalog and role-model assertions enabled.
This establishes that trial's behavior, not general routing reliability,
cost savings, or a complete newer-SDK qualification.

The opt-in live routing smoke uses the installed CLI and configured paid models,
with fresh JSON fixtures and read-only session permissions. It asks for an
outcome owner and two bounded builders without naming agent IDs, then verifies
the selected roles, actual assistant-message models, file reads, and integrated
answer. It does not reuse existing work sessions or change global configuration:

```sh
python3 integration/live-routing.py --candidate
```

Omit `--candidate` to check the installed plugin after deployment. The candidate
mode disables the installed Rings plugin only in its scratch project and loads
this build under a distinct plugin ID. Temporary session IDs and results are
printed for inspection. This test uses paid inference and is never run by
`npm run verify`.

## Implemented

- `ash-nazg` retains the full native Build tool catalog and native subagents.
- Six internal roles (`rings-worker`, `rings-owner`, `rings-nenya`,
  `rings-vilya`, `rings-narya`, `rings-wizard`) run as hidden subagents with
  native tools.
- One advisory review tool (`tools.rings.review`) and two commands (`/rings-stop`,
  `/rings-doctor`) complement native `subagent` delegation.
- Reviewer sessions persist per controller and perspective; Wizard sessions
  start fresh per dispute.
- Native family links (`parentID`) and native session state persist across
  reload without prompt replay.
- Active Stop and `/rings-stop` propagate interruption to descendants and
  suppress unwanted completion restarts.
- The terminal extension connects native Stop to cancellation of an idle Rings workflow with running descendants.
  It retains configured shortcuts, native input priority, and two-press confirmation.
  Reviewer execution and normal background delegation are unchanged.
- Ash nazg, owners, and workers receive [completion guidance](work-hierarchy.md#evidence-before-completion).
  They must compare checks with required behavior and distinguish failed checks from missing evidence.
  This guidance adds no approval gate or enforced verdict.

## Compatibility and evidence

Automated tests run against the OpenCode `2.3.0` SDK and Effect `4.1.0` using a
local scripted provider. The version check admits OpenCode `>=2.3.0` and logs a
warning outside the tested version.

Scripted tests verify plugin wiring, permissions, Stop, reload, and package
loading; they do not measure real-model quality or cost. Use the
[usage scenarios](scenarios.md) for live comparisons, and see
[differences from Build](limitations.md) for operational notes.
Instruction-delivery tests check the native model context.
The evidence exercise checks an insufficient passing test, a retention defect, and a corrected control.
Neither test establishes better model judgment.
The [two-case comparison](scenarios.md#scenario-4-check-whether-evidence-supports-a-claim) remains a real-model evaluation procedure, not a completed result.

### Native terminal Stop validation

The installed OpenCode `2.4.5` terminal was tested through a pseudo-terminal with a local scripted provider.
Workers were launched through native `subagent`, and their native job records were checked.
No paid provider, existing user session, or global configuration was used.

Without the terminal extension, Stop cancelled an active coordinator and worker.
In two idle-coordinator trials, Stop left the worker running after 20 seconds.
The native selected-worker action interrupted that worker but allowed another coordinator model call.

With the extension, all eight terminal cases passed:

- Active coordinator, and two idle-coordinator trials.
- Native selected-worker action remains separate from workflow cancellation.
- Dialog dismissal takes priority and does not arm cancellation.
- A remapped native Stop shortcut works.
- An unrelated Build session keeps its native behavior.
- A nested owner, worker, and unchanged Rings reviewer stop without another coordinator model call.
  An unrelated delegated worker keeps running.

Each Stop test checks first-press confirmation and the state after 10 and 20 seconds.
Each case confirms that test sessions are inactive during cleanup.
These results establish terminal behavior in `2.4.5`, not GUI behavior or a complete `2.4.5` SDK qualification.

Run the opt-in POSIX test with Python 3 and an installed OpenCode CLI:

```sh
npm run test:native-stop
python3 integration/native-stop.py --baseline --modes active-control,idle-escape-1,idle-escape-2,selected-worker
```

The test prints the temporary directory containing its results and terminal transcripts.
The baseline loads only the server part, so it does not use the new terminal extension.
The test takes several minutes and is separate from the default SDK suite.
