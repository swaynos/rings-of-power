# The Rings of Power

The Rings of Power is a small OpenCode v2 extension.
One Ring works directly with native tools. It can use one file-scoped worker
when delegation helps.

Give One Ring an ordinary task, the permitted files, and required checks.
It changes the files, checks the final result, and reports what remains.
There is no self-assignment protocol, goal JSON, or approval ceremony.
Human acceptance stays separate from delivery.

Use native Stop. Completed edits and native failure records remain.
Rings does not automatically replay uncertain work or resume work after reload.
It uses native sessions, messages, usage, and worker metadata, not a separate
database.

**Status:** Development build, not an accepted release.
Scripted tests cover an invoice correction, delegation, invalid input, scope,
and stopping. Real-model usability and token savings remain unproven.
See [implementation status](docs/implementation-status.md).

## Build and test

Development uses Node.js 24 or later and npm. The plugin targets OpenCode
`2.3.0` and Effect `4.1.0`. Direct checks use native tools and permissions.
The worker has bounded UTF-8 file tools and no shell.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:integration
```

`npm run verify` also checks documentation and writes a source-fingerprinted
local evidence report under `.artifacts/`.
Tests use isolated SDK hosts and a local scripted provider, not paid models.

Read the [operator guide](docs/operator-guide.md) before enabling the plugin.
The [documentation map](docs/README.md) links to scope, evidence, and risks.
