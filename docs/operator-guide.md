# Operator guide

This is a development plugin, not an accepted release.
Start in a test project. Keep credentials outside it.

## Install

Use Node.js 24 or later and OpenCode `>=2.3.0`. Automated tests run against the `2.3.0` SDK.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:integration
```

Merge `examples/opencode.jsonc` into the test project's configuration.
Replace the plugin path. Preserve unrelated settings and permissions.
OpenCode reloads configuration automatically; use `/reload` if needed.
Do not restart the shared server just to load configuration.

If updating an older configuration, replace only its Rings agent definitions
with the current example. Preserve unrelated permissions and native records.

Select **rings-one-ring**. This does not change the default Build agent.
The example worker is Luna:max. Selecting a model is not permission to run
paid experiments. Normal use starts billable model requests.

`/rings-doctor` reports the simple workflow and runtime OpenCode version without a model
request. Some clients leave its notice in the native inbox until the next turn.

## Work

Send an ordinary request:

```text
Fix the invoice discount calculation in src/invoice.ts.
Edit only that file and test/invoice.test.ts. Preserve existing work.
Run npm test. Report the changes and any failed checks.
Work directly unless a worker would help.
```

No goal JSON or self-assignment is required.
Direct work uses native tools and permissions. Shell runs on the host, not in a
Rings sandbox. The example asks for shell permission.
Use narrower native permissions for sensitive projects.

An optional worker call has this form:

```json
{
  "task": "Fix total: discount is a fraction and applies before tax.",
  "files": ["invoice.mjs"],
  "checks": ["node --test invoice.test.mjs"]
}
```

The call waits for a report from one native worker, for at most ten minutes.
The listed files are both readable and writable, relative to the current
project location. Optional `references` are readable but never writable.
Only delegate files the human permits. The tool explicitly asserts delegation
approval for `rings-worker`, plus native read/edit permissions for the assignment.
Rejecting without feedback ends the step; feedback is retained as a native tool error.
Worker tools reject protected paths, traversal, symlinks, and files over
128,000 bytes. Files must be UTF-8. A task permits at most 50 exact paths.
The worker cannot use shell, MCP, Code Mode, or further delegation.
It reads `{content, revision, nextOffset}` with `rings_read` and passes `expectedRevision`
to `rings_edit` or `rings_write`. A missing file returns null content/revision;
null on write means exclusive creation, never overwrite. Prefer the targeted
edit tool. Changed revisions and hard links are rejected before truncation.
Each file tool asserts both its custom action and native read/edit permission.
Reads return up to 8,000 characters; pass `offset:nextOffset` for another page.
The revision covers the whole file and appears before content in the output.
Its task and file scope are native session metadata; there is no Rings database.
The owner inspects the final files and runs the checks after the call returns.

The limit is one delegation per loaded location, not a cross-location or
distributed lock. Do not run workers against the same files from another
location or server. The owner must not edit worker files while the call runs.
Natural-language scope for direct work is not a sandbox.
The custom file boundary is not an OS sandbox either: revision checks do not
provide filesystem transactions against hostile concurrent processes.

## Optional coordination

See [the bounded coordination guide](coordination.md) before enabling
`options.coordination`. The default workflow does not require goal JSON.
Coordination adds a JSON `/rings-goal` command, one owner/reviewer and bounded
Wizard rulings. Stop the named owner session to stop its active subordinate
call; stopping the controller after the command returns does not stop that owner.

## Stop or failure

Use native **Stop**. The active delegate call also requests native worker stop.
Its progress metadata and return value identify the worker session.
Open that native session to inspect its messages, errors, and usage.
Its title is the start of the delegated task.

Edits remain in the project. Rings does not reset files or repeat the task.
Inspect partial work before continuing.
If an earlier worker is unresolved, inspect and stop it through native controls.
Direct work remains available; no controller unlock is needed.
Do not automatically repeat an action whose outcome is unknown.
There is no restart recovery engine. Process-loss and reload stop guarantees
are not claimed.

The final reply states changed files, checks, and incomplete work.
Passing checks and delivery do not mean that you accepted the result.
State acceptance in your own message after review.

## Test evidence

`npm test` covers input and file boundaries.
`npm run test:integration` exercises native direct work, delegation, stopping,
and installed-package loading with a scripted local provider.
It corrects an existing invoice function, preserves fixed tests and user notes,
and runs the actual check. It does not measure AI judgment or token savings.

`npm run verify` also checks documentation and stores a source-fingerprinted
report under `.artifacts/`. Add `-- --shared-smoke` for a no-model loading check
on the existing shared server. These commands do not use paid providers.
See [implementation status](implementation-status.md) for evidence and acceptance,
and the [dependency review](dependency-review.md) for unresolved risks.

OpenCode references: [Effect plugins](https://opencode.ai/docs/build/plugins/effect),
[configuration](https://opencode.ai/docs/config), and
[native tools](https://opencode.ai/docs/tools).
