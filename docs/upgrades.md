# Releases, upgrades and version drift

Rings 1.2.0 targets stable OpenCode **2.6.5 or later V2**. The development
core/plugin/schema/SDK and CLI packages are pinned together to **2.6.5**.
Use `.nvmrc` (Node **26.15.1**) and npm **12.2.3**. Native minimum and tested
version are separate: a later version is admitted but Doctor warns until it
has recorded native validation.

## Current does not mean overriding the host

OpenCode 2.6.5 pins **Effect 4.1.0**, although upstream Effect is 4.2.1.
Retain the host's exact Effect ABI; do not override its transitive dependencies
or manufacture compatibility with multiple runtime versions.

The published OpenCode 2.6.5 executable embeds **Bun 1.4.4 / Node compatibility
26.3.0**. That is distinct from the Node 26.15.1 build runner. Installing
standalone Bun 1.5.0 does not update an embedded runtime. Rebuilding the host
just to replace its embedded Bun is not this plugin's supported upgrade path.

Latest-version discovery uses the configured registry and stable `latest`
tags. Reject prerelease tags; for example, the `node` npm package currently
advertises an alpha while nodejs.org identifies 26.15.1 as stable/LTS. No
registry, credentials or provider settings need to change.

## Inspect before changing anything

From the Rings checkout, after `nvm use` and `npm ci`:

```sh
npm run doctor
npm run upgrade:check
npm run doctor -- --live --latest
```

`doctor` compares runtime hashes as well as version strings. It inventories
Rings selections in known local configuration roots, labels archived examples
and backups, flags mutable-checkout selections, and checks resolved peer
versions. `--root PATH` adds a discovery root. Without `--latest`, upstream
currency is explicitly unverified. Without `--live`, loaded scopes are
explicitly unverified. Unresolved wrappers are not silently accepted.

`--live` reads the already-running shared service and its currently loaded
locations only. It never creates a session, starts a council, asks a model,
reloads configuration or performs a migration. It refuses to use API discovery
if service status does not report a running service.

The scan is bounded to its reported roots, depth and loaded locations. It is
not proof about every file on the machine. Inventory registered project roots,
custom `statePath` values and system/managed configuration separately before a
machine-wide cutover. Keep configuration options and authentication out of
published diagnostics; only relevant local plugin/store paths are needed.

## Build one immutable release

Choose a **new** output directory whose parent exists:

```sh
npm run release:prepare -- --out .artifacts/release-1.2.0
```

This records source identity (including dirty/uncommitted files), runs the
complete `npm run verify`, checks that source did not change during verification,
packs the build, and writes `release.json`. The manifest identifies the archive,
runtime files, packaged files and verification log by SHA-256. An unsuccessful
run retains its intent and logs; it does not become a valid release.

```sh
npm run release:verify -- --release .artifacts/release-1.2.0
npm run release:install -- --release .artifacts/release-1.2.0 \
  --prefix /absolute/new/immutable/release-directory --confirm
npm run release:verify -- --release .artifacts/release-1.2.0 \
  --installed /absolute/new/immutable/release-directory/node_modules/rings-of-power
```

Installation uses normal peer resolution with lifecycle scripts disabled,
then verifies actual installed content and peer versions. It does not select a
plugin, modify a council, or imply native/real-model acceptance. It refuses an
existing unrelated prefix; an interrupted installation without a completed
receipt requires inspection, not automatic replay. Existing completed receipts
are reverified on a repeated invocation.

Run installed-package native service, terminal Stop/recovery and watcher
rehearsals against the exact artifact. An npm package test or SDK `app.version`
label alone does not demonstrate the real executable.

## Controlled live cutover

1. Inventory selected packages, effective project overrides, store paths,
   running sessions and unresolved native effects.
2. Save consistent private backups of configuration, Rings stores, native
   receipts and the OpenCode persistent data needed for host recovery. Verify
   those backups. Do not copy a live SQLite main file while ignoring its WAL.
3. Rehearse replay and explicit upgrades on private copies. Retain raw historical
   event prefixes, actors, objectives, evidence and closure records. A private
   engine rehearsal is not native quiescence evidence for the original.
4. Coordinate an authorized safe point for shared-service replacement. A CLI
   update does not itself activate the new service. Do not restart a shared
   server underneath unrelated active work.
5. Upgrade the host through its existing installation mechanism, and verify
   CLI version, executable resolution, service version and PID. Protect the
   executing session with a durable checkpoint if activation interrupts it.
6. Select the immutable Rings package in the global configuration and update
   active project overrides without changing unrelated settings. Ordinary
   plugin changes use the config watcher; do not routinely restart the service.
7. Verify one active Rings registration per location, selected source path,
   exact release and runtime hash. Preserve intentional `statePath` and budget
   options when replacing project wrappers. Do not modify archived backups.
8. Finalize old plugin scopes, positively join native participants, reconcile
   unknown effects, and explicitly upgrade eligible stores/councils.
9. Repeat live diagnostics and demonstrate a fresh council through the actual
   interface. Run real-model trials only within authorized usage.

Use `/rings-upgrade` in the original **stopped** council. It does not resume.
All councils sharing an old writer store must be stopped/closed and native
admissions settled. Empty historical stores also need an explicit writer
upgrade; their lack of workflows is not permission to leave an old plugin
scope attached or to invent a replacement council. After authorization and
scope finalization, the existing `Store.upgradeWriterEpoch()` maintenance
primitive upgrades an empty store without creating a workflow. There is no
automatic deployment-time writer migration.

Closed councils remain historical archives. Do not reopen them simply to add
new goal fields. Use the original-human `/rings-recover` path only if continuation
is actually requested. Preserve all objective revisions and reconcile the
meaning of historical short corrections before resuming an unfinished product.

## Recovery and completion

Before migrations or subsequent work, restore a known compatible
package/configuration/state combination if cutover fails. After new execution,
retain and reconcile subsequent progress: never blindly restore an old database
or attach an old binary to a new writer epoch. Inspect unknown native receipts;
never infer retry permission from a timeout.

An upgrade is complete only when the **loaded** host and plugin match the
verified release, applicable stores are current, known active overrides are
resolved, historical data is preserved, and native behavior passes. Report
upstream dependency vulnerabilities, unsupported runtime substitutions,
unperformed paid-model checks and any blocked migrations separately. Local
workflow edits are not evidence of a successful hosted CI run.
