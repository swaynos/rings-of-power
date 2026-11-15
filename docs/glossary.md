# Glossary

| Term | Meaning |
|---|---|
| Goal | The human's intended outcome, constraints, and authority. |
| Goal revision | An immutable version of the goal and its constraints. |
| Task | A unit of work tracked against a goal revision. |
| Assignment | A bounded instruction to perform a task attempt. |
| Attempt | One execution of a task under an assignment. A task can have several attempts. |
| Profile | Reusable role instructions, model settings, and permissions. |
| Session | One execution context for a profile. |
| Worker | A session performing a bounded assignment. |
| Workshop | A collection of specialist resources available to an assignment. |
| Artifact | A produced or examined item relevant to the goal. |
| Artifact version | A particular identifiable state of an artifact. |
| Evidence | A traceable observation, artifact version, source, or check result. |
| Check | A defined way to obtain evidence about a requirement. |
| Ready for verification | The worker reports that an attempt is ready for independent assessment. |
| Verified | Required checks have passed for the identified artifact and goal revision. |
| Delivered | The outcome and relevant evidence have been presented to the human. |
| Human accepted | The human has explicitly accepted the outcome. |
| Budget | A limit on a defined resource over a task or goal. |
| Reservation | Capacity allocated to an attempt before dispatch. |
| Measured usage | Resource usage reported by instrumentation, not estimated by a worker. |
| Exposure | Potential resource use not yet bounded or reconciled. |
| Cancellation | A request to stop dispatch and active work, followed by reconciliation. |
| Interruption | A stop of execution or communication whose effects may be uncertain. |
| Retry | A repeated operation after a failure or uncertainty is assessed. |
| Repair | A bounded attempt to correct a failed result or check. |
| Supersession | Replacement of work that no longer applies to the current goal. |
| Workspace | A work area assigned to an execution for artifact changes. |
| Shared resource | A resource whose state can be affected by more than one execution. |
| Managed plugin storage | Persistent JSON storage provided through OpenCode's supported plugin interface. |
| Controller | Deterministic code that validates and coordinates orchestration operations. |
| Async mutex | A mechanism that permits one protected asynchronous operation at a time. |
| Semaphore | A mechanism that limits concurrent access. One permit provides exclusive access. |
| Critical section | A protected operation, such as read, validate, and save. |
| Reconciliation | Comparison of recorded intent with observed execution before the next decision. |
| Native record | A record managed by OpenCode for its own execution concepts. |
| Ledger | A logical record of orchestration facts, not a separate database. |
