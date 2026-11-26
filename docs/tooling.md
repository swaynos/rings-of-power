# V2 tooling decisions

Rings remains a native Effect server plugin. It uses public transforms, hooks,
permission assertions and session APIs, with the embedded SDK only for isolated
tests. It does not require an MCP coordinator, a second daemon, or an OpenCode
fork.

## Decisions

- **Authorization:** `options.permission` is a catalog label, not a substitute
  for `ctx.permission.assert`. Custom tools assert their own actions; file tools
  also assert native read/edit resources. Delegation authorizes the caller's
  file scope before creating the worker. Native denial feedback, control-flow
  defects and interruption must not be flattened into successful replies.
- **Execution:** Keep the synchronous, explicitly linked worker. The native
  child lifecycle test confirms completion can wake a stopped parent. Scaling
  to asynchronous native children requires a deliberate change to that contract.
- **Editing:** Retain the strict custom boundary rather than assuming native
  permissions alone reproduce protected-path, exact-file, UTF-8, size and link
  checks. Add separate read-only references, targeted edits and stale-write
  detection. Native editing remains available to One Ring. Native formatters
  are not invoked by the custom tools; the owner must arrange final checks.
- **Coordination:** Add only a bounded, opt-in vertical slice. Keep conversations
  in sessions and versioned decision state in plugin storage. No automatic
  restart recovery or exactly-once side-effect claim.
- **Presentation:** Defer typed RPC and a TUI status panel until the flow proves
  useful. RPC is the preferred shared contract when a UI or external client
  exists; an external application should use `@opencode/client`, not embed
  another server merely to connect.
- **Dependencies:** Keep host-supplied Effect/plugin peers and pinned development
  dependencies. `src/compatibility.ts` owns the tested-version evidence and
  admission policy. A newer app-version label in a pinned SDK test does not
  establish actual newer-release compatibility.

## Evidence and next gate

Tests use a local scripted provider with no paid inference. They exercise
approval/rejection before side effects, scope, editing, Stop, native child
notifications, follow-up context, installed-package loading, dispute transitions,
and durable state after host reload. Run `npm run verify` for current,
source-fingerprinted evidence.

Before expanding roles or concurrency, run explicitly authorized real-model
comparisons of native direct work, optional delegation, and the coordination
slice. Measure correctness, total owner/worker/reviewer/Wizard tokens, elapsed
time, and human interventions. Token savings and good model judgment are not
established by deterministic transport tests.

## V2 references

- [Plugin architecture](https://opencode.ai/docs/build/plugins/)
- [Effect lifecycle and runtime dependencies](https://opencode.ai/docs/build/plugins/effect/)
- [Server hooks and permissions](https://opencode.ai/docs/build/plugins/server/)
- [Native tools and subagents](https://opencode.ai/docs/tools/)
- [Permission rules](https://opencode.ai/docs/permissions/)
- [Typed RPC](https://opencode.ai/docs/build/plugins/rpc/)
- [Network client](https://opencode.ai/docs/build/client/)
- [Embedded SDK](https://opencode.ai/docs/build/sdk/)
