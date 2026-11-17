# Implementation status

This is a development build, not an accepted release.
On November 16, 2026, the human approved direct work with one optional worker
instead of further control-first development. The obsolete controller, preview,
benchmark tooling, and their tests were later deleted with human approval.
The original architecture remains unchanged.

## Scope and evidence

The [operator guide](operator-guide.md) defines the current workflow and limits.
OpenCode `2.3.0` and Effect `4.1.0` are the tested contract.
Rings uses native sessions, messages, usage, and worker metadata.
It has no separate database, reservation protocol, or automatic restart recovery.

| Case | Evidence |
|---|---|
| Ordinary invoice correction directly and through one worker | `integration/simple.test.ts`; actual final files and Node checks |
| Invalid input, scope denial, and one active worker | `test/simple.test.ts`, `integration/simple.test.ts` |
| Native Stop preserves completed direct and worker edits | `integration/simple.test.ts` |
| Paths, symlinks, UTF-8, and file limits | `test/workspace.test.ts` |
| Installed package and current runtime only | `integration/package.test.ts` |
| Shared-server loading without a model request | `integration/shared-smoke.ts` |

Integration tests use a local scripted provider. They establish tested mechanics,
not AI judgment, remote billing, or real-model usability.
`npm run verify` records a source fingerprint, documentation checks, and test
output under `.artifacts/`. Add `-- --shared-smoke` for the shared-server check.
These commands do not use paid providers.

## Remaining acceptance

Delivery requires the requested files, agreed checks, and a report of incomplete
work. A passing check is not human acceptance.
Before release, review the identified artifact and operator workflow, demonstrate
real-model usability when separately authorized, and address the
[dependency risks](dependency-review.md).
The human must explicitly accept the release and its stated limitations.
There is no new paid trial or comparative-superiority requirement in this cleanup.

## Earlier overhead evidence

A twelve-execution Luna:max comparison of the deleted controller and baseline
passed all fixed checks. Rings used 5.70–9.51× baseline tokens, with a median
of 6.86×. Four follow-up builds passed at 8.68× and 4.80×.
Gross overhead remained unresolved. These measurements do not measure the
current implementation; token savings and dollar billing remain unproven.

Luna experiments used 711,112 reported tokens of the 20,000,000-token allowance,
leaving 19,288,888 unused. Earlier Astra use was 113,286 tokens, recorded
separately. The bounded investigation ended. The unused allowance is not a
spending target or an instruction to start more experiments.
No paid trial ran for simplification or cleanup.

Existing local evidence was not deleted:
- Failed first Luna pair: `/tmp/opencode/rings-live-6d2GGk/`.
- Luna sample and follow-up: `/tmp/opencode/rings-live-0jUpZY/` and
  `/tmp/opencode/rings-live-izvk1l/`.
- Astra observations: `/tmp/opencode/rings-live-YiwjnG/` and
  `/tmp/opencode/rings-live-CBhfEQ/`.

These paths are local, not portable repository artifacts.
Prior verification reports remain under `.artifacts/`.
