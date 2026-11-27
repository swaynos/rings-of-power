# V2 tooling decisions

Rings is a thin native Effect server plugin built on OpenCode's public session,
tool, command, and permission APIs. No sidecar daemon, custom filesystem layer,
or OpenCode fork is used.

## Decisions

- Keep full Build parity: native file, shell, and subagent tools stay untouched.
- Let OpenCode sessions own history, outcomes, `parentID` links, and usage metrics.
- Use native `subagent` for fresh `rings-worker` tasks, durable `rings-owner`
  sub-goals (`subagent_depth >= 2`), `sessionID` rework, and fresh `rings-wizard`
  dispute investigations.
- Keep reviews advisory: `tools.rings.review` reuses Nenya, Vilya, and Narya
  sessions per controller without blocking native tools.
- Propagate Stop to owned descendants and prevent child completion from waking a
  stopped parent.

See [differences from Build](limitations.md) for exact retained controls.

## Evidence

Run `npm run verify` to execute TypeScript checks, unit tests, embedded SDK
integration tests against a local scripted provider, and package checks. Use
[scenarios](scenarios.md) for real-model comparisons against native Build.

## V2 references

- [Plugin architecture](https://opencode.ai/docs/build/plugins/)
- [Effect plugins](https://opencode.ai/docs/build/plugins/effect/)
- [Server hooks and permissions](https://opencode.ai/docs/build/plugins/server/)
- [Native tools and subagents](https://opencode.ai/docs/tools/)
- [Permission rules](https://opencode.ai/docs/permissions/)
- [Embedded SDK](https://opencode.ai/docs/build/sdk/)
