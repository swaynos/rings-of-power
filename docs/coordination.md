# Bounded coordination

This is an opt-in V2 experiment, not the full Three/Seven/Nine harness.
Direct work and `rings_delegate` remain the default.

## Enable

Merge `examples/opencode.jsonc` and `examples/coordination.jsonc` into a test
project. Replace both plugin paths with the same directory. The object entry
enables `options.coordination`; configure the owner's, reviewer's, and Wizard's
models yourself. No model is selected or trial run automatically during install.
Config reloads without restarting the shared service.

Run `/rings-goal` with this JSON as its command text:

```json
{
  "goal": "Correct invoice totals without changing unrelated work",
  "subgoal": "Apply fractional discounts before tax",
  "assignment": {
    "task": "Multiply price by (1-discount) before applying (1+tax)",
    "files": ["invoice.mjs"],
    "references": ["invoice.test.mjs"],
    "checks": ["node --test invoice.test.mjs"]
  }
}
```

This is a Rings command, not an assumed native OpenCode `/goal` API.
It authorizes the file contract, persists it, reports an owner session ID, and
admits a prompt to that owner. Normal operation makes billable model requests.
One controller session owns one immutable goal contract. Start a new controller
for a changed goal or broader scope.

## Flow

1. The durable `rings-owner` session proposes a plan with `rings_review`.
2. One persistent `rings-reviewer` (Nenya) reads the actual files and calls
   `rings_assess` with an objection or `objection:null`. An unresolved review or
   objection blocks builder writes to the contract's writable files.
3. The owner can revise and review again to resolve directly, with no Wizard.
4. For a deadlock, `rings_resolve` creates a fresh read-only `rings-wizard`.
   Its `rings_rule` records the side, reason, evidence and falsifiable
   `switchCondition`.
5. A `human` ruling clears the hold within existing scope and queues an
   unfiltered, non-resuming notice to the controller. A `middle-earth` ruling
   retains the bounded hold; counsel is returned to the owner and stored.
   The owner may then revise the proposal and satisfy the reviewer directly
   with `rings_review`, spending no second Wizard round.
6. Round 2 requires a different nonblank `plan_delta`, or `evidence_delta`
   containing an approved path and its current SHA-256 revision changed since
   the first ruling. Unchanged evidence and prose pushback alone are rejected.
   A side switch also needs `invalidatedPremise`. A second `middle-earth`
   ruling escalates and retains the hold. There is no third round.
7. Once ready, the owner uses `rings_delegate` for a fresh builder. Assignments
   cannot expand writable paths or readable references, or change the required
   checks. One worker runs per loaded location.
8. The owner reads the result; One Ring runs the checks and reports delivery.
   Neither a builder report nor a ruling establishes verification or acceptance.

Owners, reviewers and Wizards cannot edit directly, run shell, use MCP, or
delegate through native subagents. Reviewer/Wizard permissions allow only
scoped native reads and their report tool. A Wizard's side changes no permissions.
The owner carries edit authorization only to authorize its scoped builder;
execution hooks reject direct owner edits. Role agents without an assignment
are inert. Removing the coordination option disables role tools and coordinated
worker writes, rather than silently dropping holds.

## Status, Stop, and reload

- `/rings-status` in the controller queues durable status without a model call.
  The owner can inspect the same state with `rings_status`.
- Open the reported **owner** session to inspect, steer, or stop it. The
  controller's command returns before owner work finishes. Stopping the
  controller afterward does not stop the owner.
- An active synchronous delegate/review/Wizard call forwards Stop to its named
  subordinate. Each wait is bounded to ten minutes. Completed edits remain.
- Sessions are explicitly linked in metadata, not through native `parentID`.
  The V2 lifecycle test demonstrates why: native child completion can resume
  a stopped parent. Session IDs remain inspectable, but native family trees
  and family cost aggregation do not include these relationships.
- Reload reads versioned state from plugin storage and never automatically
  replays a task. An unresolved `reviewing`/`ruling` state requires inspection.
  `/rings-reconcile` explicitly stops its active decision session, waits for it,
  and retains the objection hold or requires a new review. It never retries.
  Inspect and stop any active builder through native sessions separately.

Plugin storage owns contract/role/hold/ruling data only. Native sessions own
messages, usage, assignments, and execution outcomes. Writes and state transitions
are serialized inside one loaded location; this is not a transactional database
or cross-server lock.

## Limits

This slice does not implement all three reviewers, multiple sub-goals, concurrent
builders, automatic goal acceptance, capped builder advisories, RPC, or a custom
UI. Holds cover participating builder tools, not arbitrary edits by One Ring,
other sessions, or external processes. File fingerprints gate new evidence; they
do not prove the model's interpretation. A revised proposal is a distinct plan,
not automatically a sound one.

The default direct workflow is not sandboxed. Do not treat this experiment as a
security boundary against hostile plugins, processes, or administrators.
