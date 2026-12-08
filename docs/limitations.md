# Guarantees and limits

The engine enforces transitions over recorded state. It does not prove that a model's claim is correct, a reported check actually ran, or the selected check covers the required behavior. Inspect the command, native result, artifact revision, and limits.

## Evidence and acceptance

Current passing assignment evidence is not final integrated acceptance. Acceptance reviews require accepted current outcomes. Explicit rework invalidates earlier observations for that assignment. Rework, a new assignment, or a material-change milestone makes earlier acceptance reviews stale. Final acceptance needs fresh original integrated evidence after the latest assignment mutation and acceptance, plus current review opportunities for the artifact key.

Retained evidence records explicit human applicability to an unaffected assignment. It preserves the original observation and links to it; it does not rerun the check. A retained clone cannot stand in for fresh final integrated proof.

Accepted projections remain immutable after closure. Separate `lateReports` preserve later observations without changing the accepted assignment or artifact. A closed workflow is not silently reopened to incorporate them. Not every summary view exposes all historical fields.

## Native operations

SQLite makes local state changes atomic. It does not make native or remote operations exactly once. Stable native IDs and immutable hashed payloads support same-host duplicate/lost-receipt recovery on tested OpenCode 2.4.5. Restart and compaction deduplication remain pending validation, not established guarantees.

Unknown native creation stays uncertain. Absence of a session binding is not proof of non-execution. Never automatically replay an unknown start. Verified known permission or depth refusal can be failed; an arbitrary transport error cannot be classified that way merely because no child was observed.

A cancellation request or busy interrupt receipt is not confirmation that execution or cleanup stopped. Acceptance and resume require reconciled obligations. Human reconciliation can remain blocked when native lineage, marker, or quiescence cannot be established.

Write declarations reject declared conflicts and out-of-owner delegation. Darwin/Windows comparisons conservatively fold case and normalize Unicode NFC; Linux comparisons retain exact spelling. Symlink aliases and other nonlexical filesystem aliases are outside that guarantee. These checks are not a filesystem sandbox and do not replace worktrees or native permissions. Child role profiles remain effective. Explicit ancestor session caps restrict delegation; ancestor role profiles are local and are not inherited caps.

Raising global native depth from two to three permits another level for all agents in that configuration. It is not a Rings-only setting. A human command uses the native client trust boundary; Rings adds no new authentication system.

## Participation and compatibility

The Three have mandatory opportunities, not approval rights. `unavailable` means notification was not admitted or confirmed under the bounded policy. `missing` means admitted notification received no response before expiry. Both remain visible and neither means agreement. Bounded unavailable process closure does not satisfy the real-model release requirement for actual responses from all Three. A concern still needs an explicit disposition. No token allocation, usage percentage, or Wizard quota is guaranteed.

Only OpenCode 2.4.5 is tested. The version check accepting a later V2 release does not guarantee its permission-policy import ABI, admission semantics, or hook behavior. Revalidate those facts before an upgrade.

The candidate accepts only current schema 1 records with current required fields. No legacy adapter, automatic migration, or remote-execution service manager is provided. The known dependency audit is not clean; see `dependency-review.md`. Full candidate acceptance and cutover are separate from these documented contracts.


Declared write exclusion compares normalized lexical paths. It does not resolve symlinks or hard-linked filesystem objects. Distinct declared paths can alias the same object. This coordination boundary is not a filesystem sandbox or a guarantee of exclusive object identity. Native permissions remain the execution boundary.
