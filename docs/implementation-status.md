# Implementation status

This is a development build, not an accepted release.

## Implemented

- `ash-nazg` retains the full native Build tool catalog and native subagents.
- Six internal roles (`rings-worker`, `rings-owner`, `rings-nenya`,
  `rings-vilya`, `rings-narya`, `rings-wizard`) run as hidden subagents with
  native tools.
- Six `rings` tools (`delegate`, `review`, `resolve`, `wait`, `status`, `plan`)
  and four commands (`/rings-goal`, `/rings-status`, `/rings-stop`,
  `/rings-doctor`) cover background work and advisory coordination.
- Reviewer sessions persist per controller and perspective; Wizard sessions
  start fresh per dispute.
- Native family links (`parentID`) and native session state persist across
  reload without prompt replay.
- Active Stop and `/rings-stop` propagate interruption to descendants and
  suppress unwanted completion restarts.

## Compatibility and evidence

Automated tests run against the OpenCode `2.3.0` SDK and Effect `4.1.0` using a
local scripted provider. The version check admits OpenCode `>=2.3.0` and logs a
warning outside the tested version.

Scripted tests verify plugin wiring, permissions, Stop, reload, and package
loading; they do not measure real-model quality or cost. Use the
[usage scenarios](scenarios.md) for live comparisons, and see
[differences from Build](limitations.md) for operational notes.
