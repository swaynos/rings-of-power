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
- **Ash nazg (the One Ring)** turns the human's intent into action and coordinates delivery.
- **The Elven Rings (the Three)** protect value, sound reasoning, and cohesion.
- **The Dwarven Rings (the Seven)** own sub-goals across multiple tasks.
- **The Rings for Men (the Nine)** execute bounded tasks with fresh context.
- **Wizards** form one unnamed advisor class that investigates deadlocks by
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
The current implementation provides open-ended assignments and advisory reviews.
Automatic reviewer activation and real-model effectiveness remain under evaluation.

### Goals, sub-goals, and tasks

| Term | Definition | Responsibility |
|---|---|---|
| Goal | The user's explicitly supplied objective, expressed in an ordinary request. | The One Ring coordinates delivery against the user's intent. |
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

The Three are distinct, persistent identities for the lifespan of the owning harness/session.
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
task is complete. An assignment is working context, not a fixed permission set.
Builders can discover files and revise the approach within the user's objective.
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
Choose each owner's model in OpenCode configuration to suit the outcome.
Model recommendations are starting points, not requirements.

### Wizards: unbiased tie-breakers

The harness is designed for human-on-the-loop operation, not constant
human-in-the-loop approval.
One Ring is biased toward change, and the Three are biased toward preservation.
When those fixed mandates collide, a **Wizard** breaks the tie using ground
truth in Middle-earth so execution continues without burning human attention.

Wizard is one unnamed advisor class. Its purpose is independent investigation,
not permission enforcement.
The design avoids named personas (such as Gandalf, who holds Narya) and drops
configurable wizard counts.
The harness instantiates a fresh Wizard only on demand when a deadlock occurs;
uncontested work spends zero Wizard tokens.
Fresh context per dispute keeps each ruling independent of past plans and past
objections.

#### Conflict resolution and authority

1. Resolve a concrete objection directly when possible.
2. Use a fresh Wizard when independent investigation can resolve a dispute.
3. Give the Wizard the objective, proposal, objection, and relevant evidence.
4. Record the recommendation, its evidence, and what would change it.
5. Revise the approach when the evidence supports a change.
6. Ask the human when a material decision requires their judgment. Do not ask
   them to resolve routine implementation details.

Reviews and Wizard advice are advisory: they never impose holds, require
approval, or alter permissions. A new investigation should address a new fact
or a meaningful plan change, not repeat an argument.

All model choices are user-configurable.
As a default starting point, a Wizard targets **GPT-6 Sol with maximum
reasoning** or **GPT-6.1 Astra with medium reasoning**.

See the [Wizards and disputes walkthrough](docs/wizards-and-disputes.md) for a
concrete investigation, recommendation, and revision based on new evidence.

### Agent counts and model configuration

- Seven and Nine are metaphors, not concurrency limits.
- Models are configurable per agent through `agents.<agent-id>.model`.
  See [role model configuration](docs/operator-guide.md#choose-role-models).
- Reviews are optional. Each perspective's session is reused within its controller.

## Current implementation

| Display name | Agent ID |
|---|---|
| Ash nazg - coordinator | `ash-nazg` |
| Nine - worker | `rings-worker` |
| Seven - owner | `rings-owner` |
| Nenya - value | `rings-nenya` |
| Vilya - reasoning | `rings-vilya` |
| Narya - cohesion | `rings-narya` |
| Wizard - tie-breaker | `rings-wizard` |

Ash nazg is the sole human-selectable Rings profile. The other six profiles
are hidden subagents with full native tools and your existing OpenCode
permissions. Display names do not change the agent IDs used for configuration
and delegation.

Rings advertises workers, owners, and Wizards in Ash nazg's native `subagent`
catalog, and workers in an owner's catalog. Internal profiles remain hidden
from human discovery; other agents' catalogs are unchanged. Native permissions
and nesting limits still decide whether a call can execute.
Elven reviewers remain on `tools.rings.review` to preserve their identities.

Ash nazg can work directly or launch concurrent background assignments.
Builders and owners investigate, edit, test, and accept rework in the same
session; plans, file lists, and check lists are revisable working notes.
[Coordination](docs/coordination.md) provides three persistent reviewer
identities (`tools.rings.review`) alongside native `subagent` delegation for
owners (`rings-owner`), builders (`rings-worker`), and fresh Wizard
tie-breakers (`rings-wizard`).

Native Stop propagates from active Rings controllers to owned descendants.
The Rings terminal extension also handles idle controllers with running descendants.
Press your configured Stop shortcut twice to cancel that workflow.
Keep `/rings-stop` as a fallback for clients without this terminal extension.
See [differences from Build](docs/limitations.md).

**Status:** Development build, not an accepted release.
Scripted tests cover native capabilities, worker verification, concurrent
assignments, permissions, Stop, advisory review, and reload.
Real-model usability and token savings remain under evaluation; see
[implementation status](docs/implementation-status.md).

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
**Ash nazg - coordinator** (`ash-nazg`). This does not change your default agent.
OpenCode reloads configuration automatically; use `/reload` if needed, not a
shared-service restart.

Reviews are optional and require no separate coordination setting.
See the [coordination guide](docs/coordination.md).
Read the [operator guide](docs/operator-guide.md) for permissions and Stop behavior.

## How to use it

1. Open OpenCode in the project you want to change.
2. Merge the installation settings above into that project's `opencode.jsonc`, or use your global installation.
3. Choose [role models](docs/operator-guide.md#choose-role-models) available through your provider.
4. Select **Ash nazg - coordinator** (`ash-nazg`) and run `/rings-doctor` to confirm plugin capabilities.
5. Describe the result you want and any actual restrictions.

For a runnable first task, copy the [invoice starter project](docs/scenarios.md#prepare-a-project).
Then send:

```text
Correct fractional invoice discounts so they apply before tax.
Keep the public API unchanged. Preserve PROJECT.md and the existing acceptance tests.
Find the relevant code, implement the change, and run node --test.
Report the changes, check results, and anything unfinished.
```

Ash nazg can build directly, delegate, or combine both methods.
You do not need to predict the implementation files or approve an agent-created task list.
Inspect the final diff and check results. The invoice starter should finish with all four tests passing.
Inspect native child sessions and usage in OpenCode.
Use native Stop during active work, or `/rings-stop` when the controller is idle.

See [usage and evaluation scenarios](docs/scenarios.md) for reproducible starting projects,
delegated work, advisory review, and real-model comparisons.

## Build and test

Development uses Node.js 24 or later and npm. The plugin targets OpenCode
`>=2.3.0` (tested against the `2.3.0` SDK and Effect `4.1.0`). Direct checks use
native tools and permissions.
Builders use native tools, including shell and checks.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:integration
```

`npm run verify` runs TypeScript checks, unit tests, embedded SDK integration
tests, and package verification (`npm pack --dry-run`).
Tests use isolated SDK hosts and a local scripted provider, not paid models.

Read the [operator guide](docs/operator-guide.md) before enabling the plugin.
The [documentation map](docs/README.md) links to scope, evidence, and risks.
