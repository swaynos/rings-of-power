# V2 tooling decisions

Rings is a thin native Effect server plugin built on OpenCode's public session,
tool, command, and permission APIs. No sidecar daemon, custom filesystem layer,
or OpenCode fork is used.

## Decisions

- Keep full Build parity: native file, shell, and subagent tools stay untouched.
- Let OpenCode sessions own history, outcomes, parent links, and usage metrics.
- Keep delegation lightweight: `{ owner, task }` metadata on native child
  sessions, with optional `files`, `references`, and `checks` as working notes.
- Keep coordination advisory: `rings_plan` shares goals, plans, and notes;
  `rings_review` reuses Nenya/Vilya/Narya sessions per controller;
  `rings_resolve` spawns fresh Wizards. Nothing blocks native tools.
- Propagate Stop to owned descendants and prevent child completion from waking a
  stopped parent.

See [differences from Build](limitations.md) for exact retained controls.

## Evidence

Run `npm run verify` to check documentation links, unit tests, and embedded SDK
integration tests against a local scripted provider. Use
[scenarios](scenarios.md) for real-model comparisons against native Build.

## V2 references

- [Plugin architecture](https://opencode.ai/docs/build/plugins/)
- [Effect plugins](https://opencode.ai/docs/build/plugins/effect/)
- [Server hooks and permissions](https://opencode.ai/docs/build/plugins/server/)
- [Native tools and subagents](https://opencode.ai/docs/tools/)
- [Permission rules](https://opencode.ai/docs/permissions/)
- [Embedded SDK](https://opencode.ai/docs/build/sdk/)
