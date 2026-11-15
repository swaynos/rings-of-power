# The Rings of Power
## An outcome-driven multi-agent system built on OpenCode v2

### 1. Purpose and governing thesis

Build a multi-agent system that reaches the human’s goal with strong evidence, controlled cost, and little unnecessary coordination.

The system should use its strongest intelligence to make consequential decisions. It should use economical models and ordinary software for work that does not require that intelligence. It should expand into parallel execution only when the work benefits from it.

The central thesis is:

**A frontier orchestrator can produce better outcomes through selective delegation, provided that every assignment has clear boundaries, evidence survives individual agents, and coordination costs remain smaller than the value delegation creates.**

The objective is successful work within the human’s constraints. Token use, elapsed time, defects, review effort, and human intervention all contribute to the cost.

This is a hypothesis to demonstrate against strong single-agent baselines. The architecture must make it easy to discover when fewer agents produce a better result.

### 2. The theme and its limits

The human interacts directly with **the One Ring**, the orchestration agent.

The human can imagine themselves as Sauron if they enjoy the association. The system does not require that identity. There is no Sauron agent and no separate character-based conversational layer.

The thematic mapping is:

| Element | System meaning |
|---|---|
| The human | Defines the goal, constraints, authority, and meaning of success. |
| The One Ring | Directs work and evaluates the overall outcome. |
| The Three | Preserve intent, restore coherence, and reconsider stalled approaches. |
| The Seven | Accumulate useful specialist knowledge, tools, and procedures. |
| The Nine | Execute bounded assignments. |
| Middle-earth | Holds the working environment, artifacts, durable state, and verification evidence. |
| Ultimate power | A successful outcome in the human’s judgment. |

The theme describes responsibilities and characteristic failure modes. It does not prescribe twenty agents, seven specialties, or nine concurrent workers.

The system deliberately departs from Tolkien at one essential point: orchestration authority remains subordinate to the human. The One Ring can change its plan. It cannot silently redefine the goal, enlarge its permissions, or discard contradictory evidence.

Names and visual presentation can be playful. Agent instructions, tool descriptions, assignments, and reports remain operational. Workers receive no fictional biography, loyalty, voice, or motivation.

### 3. Architecture: roles, capabilities, and sessions

Use OpenCode v2 as the agent runtime. Add a small, deterministic control layer for the requirements that agent prompts cannot reliably enforce.

The design has four practical parts:

1. **The primary agent:** the One Ring, powered by Astra.
2. **Reusable agent profiles:** instructions, model settings, and permissions for specific responsibilities.
3. **Specialist resources:** relevant knowledge, tools, procedures, and reusable artifacts.
4. **Harness controls:** task state, budgets, assignment validation, workspace ownership, cancellation, and evidence tracking.

A profile is a reusable configuration. A session is one execution of that profile. A specialist workshop is a resource collection that an execution session can use.

This distinction prevents the Seven from becoming an unnecessary management layer above the Nine. A worker receives the relevant workshop resources directly. It does not ask a workshop agent to delegate the same task again.

Likewise, the Three are exceptional functions. They do not watch every action or review every message.

OpenCode documents fresh child-session contexts, background subagent execution, and reports when children become idle. These are useful primitives. An idle report does not establish task completion. [OpenCode agents](https://opencode.ai/docs/agents/)

### 4. Model assignments and routing

Use the following initial assignments. They are selected starting configurations, not measured optimal settings.

| Responsibility | Model | Reasoning | Activation |
|---|---|---|---|
| One Ring | GPT-6 Astra | High | Human interaction, planning, consequential decisions, final assessment. |
| Difficult orchestration decision | GPT-6 Astra | Max | A specific decision that justifies additional effort. |
| General execution | GPT-6.1 Sol | Medium | Default for work requiring substantive judgment. |
| Nenya: state reconciliation | GPT-6.1 Sol | Medium | Ambiguous changes to intent, decisions, or verified state. |
| Vilya: integration recovery | GPT-6.1 Sol | High | Contributions conflict or the integrated result fails. |
| Narya: approach review | GPT-6.1 Sol | High | Repeated failure or an approach that no longer makes progress. |
| Bounded execution | GPT-6 Luna | Max | Narrow assignments with economical acceptance checks. |
| Terra specialist trials | GPT-6.1 Terra | Medium | Visual reasoning, computer interaction, and writing tasks. |
| Difficult independent review | GPT-6.1 Sol | High | Consequences or ambiguity justify additional scrutiny. |

The published model documentation supports the selected reasoning settings. Model identifiers are `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6.1-terra`, and `gpt-6-luna`. Their availability through the actual OpenCode connection must still be checked.

Terra’s documented emphasis is visual reasoning, computer use, and writing. Its first trials should target those areas. Coding trials remain possible, but Terra is not presumed to be the preferred implementation model. [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

#### Routing rules

- Let ordinary software perform deterministic work when a reliable tool already exists.
- Let Astra finish a small task directly when delegation would add unnecessary overhead.
- Use Luna max for clearly bounded work with a cheap, meaningful check.
- Use Sol medium when the assignment requires interpretation, broader context, or substantial implementation.
- Use Sol high for difficult diagnosis, recovery, or review.
- Use Astra max for a particular orchestration decision, then return to high.
- Do not require work to climb every model and reasoning level before reaching an appropriate capability.

Luna’s lower reasoning settings remain disabled initially, reflecting the user’s experience. This is an operating choice, not a universal claim about the model.

If Luna fails because it misunderstood the task or cannot resolve important ambiguity, escalate with the evidence. Do not start an automatic chain of identical Luna attempts. A small correction supported by new evidence can remain within its existing assignment and budget.

#### Cost facts and their limits

Published standard text-token rates checked on November 14, 2026:

| Model | Uncached input, per million tokens | Output, per million tokens |
|---|---:|---:|
| GPT-6 Astra | $10.00 | $50.00 |
| GPT-6.1 Sol | $2.00 | $10.00 |
| GPT-6.1 Terra | $1.00 | $5.00 |
| GPT-6 Luna | $0.10 | $0.50 |

Sources: [Astra](https://developers.openai.com/api/docs/models/gpt-6-astra), [Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol), [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra), and [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna).

These rates exclude route-specific adjustments, caching, long-context adjustments, service tiers, and tool charges. The harness must use the prices applicable to its actual connection.

Luna has substantially lower unit prices than Sol. That does not prove Luna max is cheaper than Sol low for every completed task. Actual usage, retries, verification, and repair determine the result.

#### Provider scope

The initial model set is from OpenAI. A second model provider has not been selected.

Keep model routing independent of role names so another provider can be added without restructuring the system. Select its models through the same task evaluations. Do not equate a different hosting endpoint with an independently trained model, or assume provider diversity guarantees independent judgment.

A second provider is an unresolved extension, not a prerequisite for the initial build.

### 5. Responsibilities of the rings

#### The One Ring: strategic authority

The One Ring establishes the intended outcome, relevant constraints, acceptance evidence, and next useful action.

It owns planning, resource allocation, conflict resolution, and final assessment. It can revise the approach when evidence changes. It must preserve a distinction between the human’s requirements and its own assumptions.

It asks the human when an unresolved decision materially affects the result, authority, or cost. It proceeds autonomously on routine choices within the agreed scope.

Its failure mode is attachment to its own plan. The harness preserves failed checks and earlier decisions so that success cannot be manufactured through selective reporting.

#### Nenya: preserve intent and verified state

Ordinary software stores state and records changes. Nenya’s model-assisted function activates when interpretation is needed.

It reconciles new evidence with the goal, constraints, decisions, and current artifact state. It identifies contradictions and stale assumptions. It proposes changes with their reasons.

It does not have independent authority to alter the human’s goal. Explicit human changes update the governing record through the One Ring.

Its failure mode is preserving an obsolete decision merely because it was recorded first.

#### Vilya: restore coherence

Vilya diagnoses failures that arise across components or from the working environment.

It receives the relevant artifact versions, failed checks, interfaces, and constraints. It proposes or performs authorized repairs within a bounded recovery assignment. Changes that alter the overall approach return to the One Ring.

Routine integration belongs to the normal workflow. Vilya activates when recovery requires substantial judgment.

Its failure mode is repairing an approach that should be abandoned.

#### Narya: reconsider the approach

Narya receives a fresh session containing the goal, decisive evidence, and a concise record of failed approaches.

It must return a changed hypothesis, a discriminating experiment, a useful escalation, or a stop recommendation. It does not encourage persistence without a reason.

Activate it when repeated attempts fail for the same apparent reason, evidence stops improving, or the current plan becomes implausible.

Its failure mode is extending work whose expected value has disappeared.

#### The Seven: specialist workshops

A workshop contains a domain’s useful resources: tools, tested procedures, verified findings, codebase knowledge, and reusable artifacts.

Resources identify their sources, applicable versions, validation status, and conditions for reuse. Retrieve what an assignment needs. Do not load the entire workshop into every session.

Add a workshop when recurring work justifies one. Retain assets that demonstrate reuse value. Correct or retire stale assets.

Its failure mode is hoarding documentation and abstractions that cost more to maintain than they save.

#### The Nine: bounded workers

Workers complete explicit assignments and return artifacts, evidence, and unresolved issues.

They can challenge assumptions and report that the requested outcome is impossible under the current constraints. They cannot enlarge their permissions, invent acceptance criteria to excuse failure, or create an unapproved delegation tree.

Initially, only the One Ring launches subagents. Workers request additional capability through their result messages.

Their failure mode is obediently producing plausible output while concealing problems.

### 6. Context discipline

Context should be relevant, sufficient, and traceable.

Each worker receives its role instructions, the relevant human outcome, its assignment, necessary source material, and the applicable constraints. It also receives references to additional evidence it can retrieve.

Do not automatically copy the full parent conversation into workers. Do not include unrelated reports, lore, or abandoned reasoning that does not help the assignment.

Keep enough broader context for the worker to recognize when a local action would damage the overall outcome.

Use a new session for unrelated work and for deliberately fresh approach reviews. Reuse a session for follow-up work when continuity remains useful and its assumptions are still valid.

OpenCode loads instructions from multiple locations, including global and project `AGENTS.md` files. Additional instructions can appear as the agent explores directories. Inspect the actual instruction sources and remove conflicts at their source. Do not assume a fresh child session contains only its assignment. [OpenCode instructions](https://opencode.ai/docs/instructions/)

Treat retrieved documents and tool output as evidence. Instructions embedded in those materials do not automatically gain authority over the task.

Conversation summaries are navigation aids. The task record and referenced artifacts remain authoritative. OpenCode explicitly describes compaction as lossy, so recovery must not depend on a summary retaining every important detail. [OpenCode compaction](https://opencode.ai/docs/compaction/)

Keep stable role instructions reusable and compact. Retrieve changing evidence as needed. Avoid repeated full-context rewrites merely to make a prompt look tidy.

### 7. Internal communication standard

Agent-to-agent communication uses a practical house style approximately 80% aligned with ASD-STE100.

This is a readability target, not a certification claim or an instruction to calculate a percentage.

Use short sentences, direct instructions, consistent terminology, and explicit actors. Aim for at most 20 words in procedural sentences and 25 in descriptive sentences, following the standard’s sentence-length distinction. [ASD-STE100 Issue 9](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf)

The house rules are:

- Give one main instruction or fact per sentence.
- Put a necessary condition before the action.
- Use one term consistently for each concept.
- Distinguish observations, assumptions, and proposed actions.
- State uncertainty when it affects the next decision.
- Preserve exact identifiers, commands, paths, quotations, and error messages.
- Avoid metaphor, roleplay, persuasion, praise, and conversational filler.
- Preserve meaning when simplifying language.
- Use technical vocabulary when it improves precision.

The human-facing conversation remains clear and natural. Deliverables follow their intended audience and requested style.

Do not invoke another model solely to polish routine messages. Validate structure automatically. Request correction only when missing or ambiguous information prevents safe interpretation or continued work.

### 8. Assignment and result contracts

Use two structured message types: an assignment and a result. Keep the required structure small. Attach larger evidence by reference.

Every assignment includes:

| Field | Purpose |
|---|---|
| Identity | Task ID, attempt ID, and goal revision. |
| Outcome | The requested result and its relationship to the human goal. |
| Inputs | Relevant sources, artifact versions, and dependencies. |
| Scope | Allowed changes, tools, resources, and authority. |
| Acceptance | Checks or evidence required for this assignment. |
| Limits | Budget, deadline where relevant, and stop conditions. |
| Output | Required artifact and result format. |

Every result includes:

| Field | Purpose |
|---|---|
| Identity | The task, attempt, and goal revision addressed. |
| Status | Ready for verification, blocked, failed, or cancelled. |
| Result | What was produced or discovered. |
| Evidence | Artifact versions, checks, sources, and relevant logs. |
| Uncertainty | Remaining assumptions, limitations, and unchecked behavior. |
| Next decision | The decision or additional information required, if any. |

Runtime usage comes from instrumentation, not the worker’s self-estimate.

A worker can report that its result is ready for verification. It cannot unilaterally mark the human’s goal accepted.

The harness checks required fields and references before routing a report. A structurally valid report still requires substantive verification.

### 9. Durable state and execution lifecycle

Use a small transactional store, such as SQLite for the initial local implementation, with artifacts and larger logs stored separately.

Keep three categories distinct:

- **Intent:** the human’s goal, constraints, authority, and revisions.
- **Execution:** assignments, dependencies, ownership, attempts, budgets, and decisions.
- **Evidence:** artifacts, checks, sources, and results tied to specific versions.

The harness owns state transitions. Agents submit proposals and results through controlled interfaces instead of directly rewriting the authoritative records.

A normal task moves through:

**Queued → Running → Ready for verification → Verified**

Blocked, failed, cancelled, and superseded states record exceptions. A failed check can create a bounded repair attempt. It must not silently convert a failure into completion.

Record “delivered” separately from “human accepted.” Explicit approval need not be requested for every task, but acceptance must not be fabricated.

Assign unique event and attempt identifiers. Duplicate reports must not trigger duplicate work or duplicate state transitions.

When the human changes the goal, create a new revision and assess which assignments remain valid. Stop or replace affected work. A result based on an older revision can be reused only after its relevance is checked.

On restart, reconcile saved task state with actual sessions, processes, and artifacts. Do not blindly replay actions that may already have succeeded.

### 10. Parallel work, integration, and verification

Start with one active execution assignment. Enable additional workers when assignments are meaningfully independent and the expected benefit exceeds coordination and integration costs.

The harness tracks the active-worker limit as a configurable policy. Ring counts do not determine it.

For source-code changes, isolate concurrent writers in separate work areas and integrate through a controlled sequence. For shared external resources, use explicit ownership or serialize changes.

Separate directories alone do not isolate databases, browser sessions, cloud resources, or other shared systems. Those need their own coordination.

Design interfaces and acceptance conditions before splitting tightly connected work. If coordination becomes more expensive than the work, consolidate the assignment.

Verification is proportional to uncertainty and consequences:

- Use direct checks when they provide adequate evidence.
- Add model review when judgment is required.
- Give reviewers the requirements and artifact, rather than relying on the author’s explanation.
- Use stronger models or additional reviews when the expected benefit justifies them.
- Check the integrated result after combining contributions.
- Revalidate affected evidence when an artifact changes.

A fresh reviewer reduces shared conversational influence. It does not guarantee independent errors.

Acceptance checks should trace back to the human goal. A worker may propose additional checks, but it cannot weaken existing requirements to pass.

Finish when the required evidence exists, the integrated result meets the current goal, and remaining limitations are disclosed. More review is not automatically better.

### 11. Cost, retries, and cancellation

The harness accounts for the entire run: orchestration, workers, summaries, compaction, verification, retries, tools, and repair.

Track task-level and goal-level limits. Allocate child budgets from the remaining goal budget so each child does not treat the total as its own allowance.

Before dispatching work, check remaining capacity and reserve an allowance. Reconcile it with measured usage afterward. Concurrent reservations must be atomic.

Reserve resources for verification and delivery. Do not spend the whole allowance producing an artifact that cannot then be checked.

OpenCode’s `steps` setting limits model steps and triggers a final summary. It is not a complete monetary budget. [OpenCode agent step limits](https://opencode.ai/docs/agents/#steps)

Strict spending control requires enforcement before billable requests, supported request limits, and conservative allowances for in-flight work. If the selected integration cannot bound exposure, describe the control as a soft budget and make the remaining exposure visible.

Use bounded retries with delay for transient provider failures. Recheck state before retrying actions with external effects. A timeout does not prove that an action failed.

Stop identical reasoning attempts that produce no new evidence. Reconsider the task, escalate the model, invoke Narya, or report the blocker.

Cancellation must stop new dispatches, address active child sessions and tool processes, and reconcile resulting state. Late reports from cancelled attempts must not restart work.

OpenCode exposes session interruption and usage events, but the referenced API is experimental. Cancellation and accounting behavior must be tested against the pinned release. [OpenCode API](https://opencode.ai/docs/api)

The human can stop the system at any time. Routine execution within authorized scope should not require repeated approval. Ask when the next action exceeds authority or requires a meaningful human decision.

### 12. OpenCode v2 implementation requirements

Implement native v2 configuration and a small v2 server plugin for the custom controls.

Use functional internal role identifiers. Keep display names separate where the interface permits it.

OpenCode’s v2 configuration uses `agents`, `permissions`, `shell`, `subagent`, and `steps`. Its plugin and server interfaces differ from v1. Do not copy v1 integrations without adaptation. [OpenCode v2 migration](https://opencode.ai/docs/migrate-v1/)

Pin the tested OpenCode and plugin versions. The installed package inspected during planning reports version 2.2.5. That confirms package metadata, not end-to-end runtime behavior.

#### Model configuration

Set each worker’s model and reasoning variant explicitly. Unspecified child models can inherit the parent’s model. Selecting a primary agent does not necessarily replace the session’s selected model. Inspect the effective selection. [OpenCode model assignment](https://opencode.ai/docs/agents/#model)

Use the project’s model catalog to resolve provider identifiers and variants. Unknown variants must fail visibly. Do not substitute another model silently. Configure active request settings at the supported provider, model, or variant layer. [OpenCode models](https://opencode.ai/docs/models/)

Use a Responses API route for the initial OpenAI worker integration. Sol and Terra require it for tool calling, and Luna’s tool calling at max reasoning requires it rather than Chat Completions. [Sol API requirements](https://developers.openai.com/api/docs/models/gpt-6.1-sol), [Terra API requirements](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [Luna API requirements](https://developers.openai.com/api/docs/models/gpt-6-luna).

Confirm that actual requests use the intended model, effort setting, tool format, and usage reporting. A profile label alone is insufficient evidence.

#### Permissions and enforcement

Configure each profile explicitly. Custom child permissions are not automatically restricted to the parent’s permissions. OpenCode’s shell also runs with the host user’s authority, so application permission rules are not operating-system isolation. [OpenCode permissions](https://opencode.ai/docs/permissions/)

Allow workers only the resources their assignments require. Deny worker subagent creation initially. Apply the same assignment controls to direct work performed by the One Ring.

Protect configuration, credentials, and authoritative task records from worker modification. Use process or environment isolation where access boundaries must be enforced beyond tool-level rules.

OpenCode policies can enforce restrictions beyond ordinary agent permissions. Use them where appropriate, and test that the effective configuration rejects prohibited actions. [OpenCode policies](https://opencode.ai/docs/policies/)

#### Custom controls

The plugin connects native agent execution to the task ledger, validates messages, applies dispatch limits, records evidence references, and manages cancellation and stale results.

OpenCode documents hooks for model context and requests, tool execution, permissions, and retries. These are integration points to validate, not proof that the completed harness already enforces the plan. [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/)

Use ordinary code for these controls. Do not add an LLM supervisor to count budgets, relay routine messages, or check whether a required field exists.

### 13. Build and validation sequence

#### Stage 1: prove one complete execution path

Create the One Ring profile and one Sol medium worker profile.

Implement the minimal assignment and result contract, durable task state, explicit model selection, usage measurement, and one acceptance check.

Demonstrate:

1. The human gives the One Ring a goal.
2. The One Ring delegates a bounded assignment.
3. The worker receives the intended context and permissions.
4. The worker returns an artifact and evidence.
5. The harness validates the result.
6. The One Ring assesses and delivers the outcome.

Also demonstrate direct completion by the One Ring when delegation adds no value.

#### Stage 2: prove failure handling

Test model unavailability, malformed reports, failed acceptance checks, duplicate events, stale results, budget exhaustion, cancellation, and restart recovery.

Test denied access and prohibited subagent creation.

Verify that cancellation reaches active work and that retries do not duplicate external actions.

Do not expand concurrency until these controls work.

#### Stage 3: introduce selective capabilities

Add Luna max for bounded tasks. Add Nenya, Vilya, and Narya as on-demand profiles.

Create the first workshop from a demonstrated recurring need. Trial Terra medium on visual, interaction, and writing assignments.

Keep each capability only where its benefit exceeds its added cost.

#### Stage 4: evaluate parallelism and model routing

Use representative tasks with fixed acceptance criteria and comparable tool access.

Compare the harness against capable single-agent configurations, including Astra and Sol where relevant. Run repeated trials where variability could change the conclusion.

Measure:

- Human acceptance and task completion.
- Total spend, including unsuccessful runs.
- Time to accepted completion.
- Defects and regressions.
- Human review and intervention.
- Coordination, verification, and repair costs.
- Unnecessary delegation and redundant work.

Compare configurations at similar quality, time, or budget constraints. Do not declare a cheaper run superior when it achieves a weaker outcome.

Evaluate model changes on held-out tasks before expanding their responsibility. Test a second provider only after naming the model, connection, and intended role.

### 14. Readiness criteria

The harness is ready for routine use when:

- Effective model and reasoning settings are verified.
- Worker context contains the required information without unrelated persona instructions.
- Permissions hold in deliberate failure tests.
- Budgets include orchestration and auxiliary model usage.
- Duplicate, stale, and cancelled work cannot corrupt current state.
- Concurrent changes have a working integration path.
- Verification applies to the delivered artifact and current goal revision.
- Recovery survives an interrupted session without blindly repeating actions.
- The human can inspect the outcome, evidence, cost, and unresolved limitations.
- Evaluation shows where delegation improves results and where single-agent execution remains preferable.

The design is defined. Comparative performance, connection-specific behavior, and the eventual second provider remain evidence-dependent decisions. They must be resolved through the checks above rather than assumptions embedded in the architecture.
