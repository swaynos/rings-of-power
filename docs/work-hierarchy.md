# Work hierarchy

Ash-nazg communicates with the human and advocates approaches. A separate persistent Game Master coordinates that same session and the other participants.

Use a direct Game Master worker for a bounded repair or check. Several tool calls do not by themselves require an owner. Use an owner when several bounded assignments need integration.

The native tree is Ash-nazg → Game Master → owner → worker. Owners are the Seven; workers are the Nine. Reviewers and direct workers are children of the Game Master. Native depth three supports the owner tree. Raising `experimental.subagent_depth` from two to three affects all agents in that configuration. Do not flatten the tree to evade a limit.

## Assignment authority and scope

An assignment states the outcome, boundaries, acceptance requirement, dependencies, and write paths. Dependencies must be current and accepted. An owner can delegate only while its assignment and owner ancestry are current and eligible. Stale, blocked, or accepted ownership does not grant new commitment authority.

Child write paths must fit the parent's declared scope. Paths must be explicit relative paths without traversal, globs, or repository-root declarations such as `.` and `./`. Unrelated active overlap is rejected. Darwin/Windows checks conservatively fold case and normalize Unicode NFC, while stored paths keep their spelling. Linux checks retain exact distinctions. Ancestor containment is allowed for valid delegation, not as an exemption for invalidated descendants with unconfirmed cancellation.

Owners delegate implementation, handle repair, integrate results, and verify outcomes. A worker reports to its owner. The owner accepts the current reported assignment or requests eligible rework in the same confirmed actor session. A worker turn or message receipt does not complete an outcome. Delegated outcomes must be accepted before the owner outcome is accepted.

Create acceptance reviews only after all current outcomes are accepted. A new assignment or material-change milestone also stales earlier acceptance reviews. Rework reacquires write exclusion. It rejects accepted or stale work and unreconciled native creation. It requires new observations after the rework barrier and makes earlier acceptance reviews stale. Use a fresh artifact revision key for the next Three acceptance opportunities.

## Correction and integration

Only immediately previous current, nonstale, explicitly unaffected assignments can be retained after a bounded human correction. Invalidation propagates through owner descendants and dependent outcomes. Historical stale work stays historical. Retained evidence records assignment applicability and original provenance; it is not a new experiment.

After assignment acceptance, perform a fresh original integrated check. Final acceptance cannot reuse a carried clone or an integrated observation recorded before the latest assignment mutation.

Escalate cross-owner dependencies, material scope changes, failed assumptions, and unresolved concerns. The Game Master need not approve each routine action within an owner's valid scope. Pending original human classification nevertheless suspends all new commitments.

## Native access is separate

Declared paths are lexical coordination exclusions, not filesystem permissions. Symlink aliases and other nonlexical filesystem aliases are outside this guarantee. Use worktrees for stronger edit isolation. Native child profiles remain effective. Explicit ancestor session policies cap delegation; ancestor role profiles are local. For example, Ash's profile denial of a direct action does not itself prohibit an independently permitted Game Master action. Use an explicit session cap when the restriction must apply through delegation.

Keep native permission and depth checks in force. An ownership record or successful model request is not permission to bypass them.
