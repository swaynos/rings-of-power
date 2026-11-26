# The Rings of Power

Your project is Middle-earth. Its code, documents, and infrastructure form a
world with an existing order. You are Sauron: you imagine what that world could
become, and reach for the One Ring to bring it under your will.

But Middle-earth is not empty, and your will is not its only influence.
The Elven Rings defend what they believe the project must retain.
Wizards can join either side to break deadlocks based on evidence.
Their allegiance shifts only when new evidence or a revised plan invalidates a prior ruling.

**Disagreement becomes an intentional mechanism.**

This is not simply a cooperative team wearing Tolkien names.
The intended harness gives competing influences a place in the work.
A challenge to a plan can be useful evidence, not merely a coordination failure.
The purpose is to expose conflicts and tradeoffs before they become changes to
the project, not to manufacture arguments or reward obstruction.

## Design intent for agents

**The Three preserve, the Seven own outcomes, the Nine execute assignments, and Wizards break deadlocks.**

The architecture remains under exploration:

- **Middle-earth** is the shared project space, not an agent or a task database.
- **Sauron** is the human on the loop who defines what that space should become.
- **The One Ring** turns the human's intent into action and coordinates delivery.
- **The Elven Rings (the Three)** protect value, sound reasoning, and cohesion.
- **The Dwarven Rings (the Seven)** own sub-goals across multiple tasks.
- **The Rings for Men (the Nine)** execute bounded tasks with fresh context.
- **Wizards** form one unnamed, read-only advisor class that breaks deadlocks by
  choosing the side backed by evidence, keeping human-on-the-loop work moving.

For agents interpreting this design, disagreement is substantive.
Actors may contest a proposed change, its assumptions, or its consequences.
They are not merely departments that must endorse the One Ring's plan.
A useful disagreement makes the conflict, supporting evidence, and available
choices explicit. Agreement alone is not proof that a proposal is sound.

The harness would need explicit objectives, influence boundaries, and conflict
resolution rules. Allegiance is separate from authority: changing sides does
not itself grant new permissions.
The metaphor does not authorize agents to ignore human instructions, alter
files outside scope, or invent hidden goals.
The full mechanics are not implemented. The opt-in slice below implements only
one bounded owner/reviewer/builder/dispute path; this vision does not activate it.

### Goals, sub-goals, and tasks

| Term | Definition | Responsibility |
|---|---|---|
| Goal | The user's explicitly supplied objective; the current slice uses `/rings-goal`. | The One Ring coordinates delivery against the user's intent. |
| Sub-goal | A verifiable outcome needed to achieve the goal. | A Dwarf owns the outcome, its acceptance criteria, and its dependencies. |
| Task | A bounded assignment that contributes to a sub-goal. | A builder executes the assignment within its scope and verifies the result. |

The user's explicit goal is the source of intent.
Native OpenCode `/goal` integration has not been established.
The One Ring decomposes it without silently replacing it.
Sub-goals describe outcomes; tasks describe the work needed to reach them.
Finishing the task list does not prove the outcome.
The completed sub-goals must together satisfy the user's goal.

See the [offline notes example](docs/work-hierarchy.md) for two sub-goals and
their task assignments.

### The Three: enduring adversaries

Each Elven Ring defends a distinct interest and challenges the direction of the
work. The lore inspires their charters; their purpose is substantive disagreement.

#### Nenya: preserve essential value

Galadriel's ring preserves Lothlórien against decay.
Nenya protects the qualities that make the project worth having.
These can include speed, simplicity, expressive power, or a distinctive workflow.
The user's intent and the project's purpose establish which qualities matter.

Nenya preserves value, not clutter.
It can favor deletion when compatibility layers or obsolete abstractions threaten
the project's essential qualities.
Preserving a disposable V0.1 API, for example, can cost more simplicity than it
protects. Nenya challenges changes that turn a small tool into a framework or
burden a direct workflow with ceremony.

> **What valuable property of the existing world does this change destroy?**

- **Bias:** Preservation of essential value.
- **Failure mode:** Mistaking a familiar implementation for an essential quality.

#### Vilya: challenge the reasoning

Elrond's wisdom and healing inspire Vilya's concern for the underlying problem
and the proposed remedy.
Vilya challenges the argument connecting the proposed work to the goal:
why should this approach succeed, and what must be true for it to work?

Vilya examines plans before implementation and revisits them as evidence changes.
It constructs counterexamples, traces consequences, and considers materially
different approaches.
It challenges symptom fixes, contradictory assumptions, and task lists that can
finish without achieving the goal.
Tests and experiments support that judgment.
Vilya's responsibility is to challenge the reasoning, not to own an integration
test suite.

> **Does this work remain sound when its parts interact and its assumptions fail?**

- **Bias:** Explanations that survive scrutiny across the whole solution.
- **Failure mode:** Pursuing theoretical objections after practical evidence is sufficient.

#### Narya: preserve cohesion

Gandalf's ring kindles courage and resistance to weariness and domination.
Narya protects people's ability to understand and shape the project through a
coherent design. The result must make sense as one project.

Narya examines directory structures, documentation choices, interface design,
names, and abstractions.
People should be able to predict where a responsibility belongs and where its
explanation lives.
Related interfaces should share concepts unless a meaningful difference requires
another design.
Narya challenges locally reasonable additions that make the whole harder to
understand.
It can also challenge an established convention that no longer serves the project.

> **Can the people responsible for this system still understand, operate, and change it?**

- **Bias:** Cohesion and a comprehensible whole.
- **Failure mode:** Enforcing superficial uniformity where genuine differences deserve different designs.

#### Independent judgment and lifetime

The Three can disagree about the same change.
For a compatibility layer, Nenya questions the cost to simplicity.
Vilya questions whether compatibility is necessary to achieve the goal.
Narya questions the competing concepts and interfaces it introduces.

The Three persist for the lifespan of the owning harness/session.
Their findings, disputed assumptions, and accepted tradeoffs carry across tasks
and sub-goals.
"Eternally running" describes enduring identity and responsibility, with activation
as relevant work occurs.

Capability takes priority over cost.
All model choices are user-configurable; in the GPT-6 family, the default target
is **GPT-6 Sol with high or maximum reasoning**.
Each objection identifies the protected property, evidence, consequence, and
conditions for resolution.
Direct resolution comes first; unresolved deadlocks route to
[Wizard tie-breaking](#wizards-unbiased-tie-breakers).

### The Nine: fresh builders

The Nine are capable, economical builders whose lifetime is one task.
Each assignment starts with fresh context: the task, parent sub-goal, relevant
facts, scope, constraints, and completion criteria.
Builders receive the context they need rather than the parent's full conversation.

A builder investigates, implements, verifies, and corrects its work until the
task is complete.
If intervention is necessary, it reports a concrete blocker.
It returns results, verification evidence, and unresolved issues.
Each new assignment starts fresh; investigation and rework stay within the same
task context.

The model policy balances capability and cost.
In the GPT-6 family, the default target is **GPT-6 Luna with maximum reasoning**.

### The Seven: durable owners

The Dwarves were stubborn and hardy; their rings did not turn them into wraiths
or bring them under Sauron's direct control.
The Seven express that independence through durable ownership and technical
judgment.
Each Dwarf typically persists for a sub-goal, across investigation,
implementation, integration, and rework.

A Dwarf develops an approach, works directly, and commissions bounded tasks from
the Nine.
It retains context, integrates results, and revises its approach as evidence
exposes gaps. Its responsibility outlasts the original task list.
Its ownership ends when the sub-goal is completed, cancelled, or explicitly
reassigned.

The Nine complete assignments; the Seven establish that the outcome holds.
Dwarven independence does not override human instructions.
The default model policy for the Seven remains open.

### Wizards: unbiased tie-breakers

The harness is designed for human-on-the-loop operation, not constant
human-in-the-loop approval.
One Ring is biased toward change, and the Three are biased toward preservation.
When those fixed mandates collide, a **Wizard** breaks the tie using ground
truth in Middle-earth so execution continues without burning human attention.

Wizard is one unnamed, abstract, read-only agent class.
The design avoids named personas (such as Gandalf, who holds Narya) and drops
configurable wizard counts.
The harness instantiates a fresh Wizard only on demand when a deadlock occurs;
uncontested work spends zero Wizard tokens.
Fresh context per dispute keeps each ruling independent of past plans and past
objections.

#### Conflict resolution and blocking authority

1. **Direct resolution first:** When an Elven Ring files an objection, One Ring
   or the owning Dwarf can accept it or satisfy its `resolutionConditions`
   directly with no Wizard invoked.
2. **Deadlock trigger:** The harness invokes a fresh Wizard only when One Ring
   or a Dwarf remains deadlocked with an Elven Ring, or when two or more of the
   Three disagree on the same change.
3. **Ground-truth audit:** The Wizard inspects the user's goal, the proposal, the
   objection, and actual project files (read-only). It checks whether either
   side has fallen into its documented failure mode.
4. **Side selection sets blocking effect and routing:**
   - **Siding with the human (Sauron):** Lifts the Elven hold so work proceeds
     within existing permissions. The Wizard sends one brief, unsolicited,
     non-blocking notice directly to the human, unfiltered by One Ring.
   - **Siding with Middle-earth:** Imposes a bounded hold on the contested
     change without interrupting the human. Counsel is logged in session
     metadata and routed to the Three (to sharpen or reconcile objections), to
     the owning Dwarf (to revise sub-goal contracts or tasks), and seldomly as a
     single capped, read-only hazard notice to a builder from the Nine.
5. **Rare escalation:** The harness pauses for the human only if a Round 2
    deadlock still blocks the goal, or if resolution requires changing the
    goal or expanding human-approved scope or permissions.

#### Switching sides and authority limits

Every Wizard ruling MUST name a falsifiable `switchCondition` stating the exact
file evidence, check result, or plan revision that would flip its side.
Re-evaluation is capped at two rounds (at most one allegiance switch per
dispute).
The harness rejects Round 2 in code unless a concrete `evidence_delta` (new
check output or file proof) or `plan_delta` (revised plan, scope, or contract)
exists; prose pushback alone cannot trigger re-evaluation or change a Wizard's
side.
Switching sides flips both the blocking effect and advisory channel and records
the invalidated premise and new evidence.

Allegiance never changes permissions.
A Wizard remains read-only on either side and cannot edit files, run shell
commands, or delegate.
Rare direct contact with a builder from the Nine is capped at one read-only
advisory per task, requires a cited hazard inside the builder's file scope, and
cannot instruct the builder to ignore human intent or widen its scope.

All model choices are user-configurable.
As a default starting point, a Wizard targets **GPT-6 Sol with maximum
reasoning** or **GPT-6.1 Astra with medium reasoning**.

See the [Wizards and disputes walkthrough](docs/wizards-and-disputes.md) for a
concrete tie-break, side switch, and bounded Men-builder advisory.

### Open design decisions

- Whether Seven and Nine are literal concurrency limits remains open.
- The default model policy for the Seven remains open.
- The Three are three distinct, persistent identities.
- Scaling the bounded V2 coordination slice into all three persistent reviewers,
  multiple owners, and concurrent builders remains open.

## Current implementation

Today, The Rings of Power is a small OpenCode v2 extension.
One Ring works directly with native tools. It can use one file-scoped worker
when delegation helps. Workers have exact writable files, separate read-only
references, targeted edits, and revision checks against stale overwrites.

An [opt-in coordination slice](docs/coordination.md) adds one explicit goal,
one durable owner, one persistent Nenya reviewer, fresh builders, and fresh
read-only Wizards with evidence-gated two-round rulings. Holds block coordinated
builder writes. The full Three/Seven/Nine hierarchy and native `/goal`
integration remain unimplemented.

Give One Ring an ordinary task, the permitted files, and required checks.
It changes the files, checks the final result, and reports what remains.
There is no self-assignment protocol, goal JSON, or approval ceremony.
Human acceptance stays separate from delivery.

Use native Stop. Completed edits and native failure records remain.
Rings does not automatically replay uncertain work or resume work after reload.
It uses native sessions, messages, usage, and worker metadata. The opt-in slice
stores only its contract, hold, role IDs, and rulings in native plugin storage;
it does not duplicate conversations in a separate database.

**Status:** Development build, not an accepted release.
Scripted tests cover an invoice correction, delegation, invalid input, scope,
stopping, permissions, disputes, and reload without replay. Real-model usability
and token savings remain unproven.
See [implementation status](docs/implementation-status.md).

## Local installation

This is a local development installation, not a published release. Use Node.js
24 or later and OpenCode `>=2.3.0` (automated tests use the `2.3.0` SDK).

From this checkout, install dependencies and build the plugin:

```sh
npm ci --ignore-scripts
npm run build
```

Add the checkout's absolute path to `plugins` in your project's `opencode.jsonc`
(or `~/.config/opencode/opencode.json` for all your projects):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/rings-of-power"]
}
```

Merge this entry and the `agents` definitions from
[`examples/opencode.jsonc`](examples/opencode.jsonc) into your existing config;
preserve unrelated settings and choose models available to you. Then select
**rings-one-ring**. This does not change your default agent.
OpenCode reloads configuration automatically; use `/reload` if needed, not a
shared-service restart.

Coordination is optional and disabled by default; see the
[coordination guide](docs/coordination.md) to enable it.
Read the [operator guide](docs/operator-guide.md) for permissions and Stop behavior.

## Build and test

Development uses Node.js 24 or later and npm. The plugin targets OpenCode
`>=2.3.0` (tested against the `2.3.0` SDK and Effect `4.1.0`). Direct checks use
native tools and permissions.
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
