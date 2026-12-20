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
Rings of Power brings a persistent council of Rings, Elves, and Wizards to
OpenCode V2 — with a **Game Master** pulling it all together so competing
influences have a real place in the work.
A challenge to a plan is useful evidence, not a coordination failure.
The purpose is to expose conflicts and tradeoffs before they reshape the project,
not to manufacture arguments or reward obstruction.

> **Status:** Goal-preserving recovery candidate under validation. Source, installed-package, real-model and local deployment evidence are separate gates. See [goal recovery](docs/goal-recovery.md) and the validation records; historical trial failures remain retained.

**Current integration target:** Rings 1.2.0 / OpenCode 2.6.5, with Node 26.15.1
for development. See [releases and upgrades](docs/upgrades.md) for immutable
installation, explicit historical migration, recovery and version-drift checks.
The source version does not establish what a running service has loaded.

## The cast of Middle-earth

**The Three preserve, the Seven own outcomes, the Nine execute assignments, Wizards break deadlocks, and the Game Master pulls it all together.**

- **Middle-earth** is the shared project space — not an agent or a task database.
- **Sauron** is you, the human on the loop who defines what that space should become.
- **Ash-nazg (the One Ring)** is your voice and advocate. It receives your objective,
  champions approaches, and reports evidence and disagreements back to you.
- **The Game Master** sits behind the screen and runs the table. Connected to
  your Ash-nazg session, it tracks the campaign state, calls the factions to
  the table, and holds everyone to the rules — managing outcomes, dependencies,
  evidence, and disputes so Ash-nazg can't fudge the rolls, cherry-pick
  reviewers, or act as a second GM.
- **The Elven Rings (the Three)** protect essential value, sound reasoning, and cohesion.
- **The Dwarven Rings (the Seven)** own verifiable outcomes across multiple tasks.
- **The Rings for Men (the Nine)** execute bounded assignments with fresh context.
- **Wizards** are an unnamed advisor class that investigates unresolved disputes
  using ground truth, keeping human-on-the-loop work moving.

Disagreement here is substantive. Actors may contest a proposed change, its
assumptions, or its consequences — they are not departments rubber-stamping the
One Ring's plan. At the same time, allegiance is separate from authority: the
metaphor never authorizes agents to ignore your instructions, bypass native
permissions, or invent hidden goals.

### Goals, outcomes, and assignments

| Term | What it is | Who owns it |
|---|---|---|
| Goal | Your explicitly supplied objective, expressed in an ordinary request. | **Ash-nazg** advocates for your intent; the **Game Master** coordinates the council against it. |
| Outcome | A verifiable result needed to achieve the goal. | **The Seven** (owners) own the outcome, its dependencies, integration, and verification. |
| Assignment | A bounded piece of work contributing to an outcome. | **The Nine** (workers) execute the assignment and verify its result. |

Finishing a task list does not prove an outcome. For a single bounded task, the
Game Master can dispatch a direct worker; when several assignments need
integration, it brings in a Dwarf owner. See
[work hierarchy](docs/work-hierarchy.md) for how outcomes and assignments fit
together.

### The Three: enduring adversaries

Each Elven Ring defends a distinct interest and challenges the direction of the
work. The lore inspires their charters; their purpose is substantive disagreement.

#### Nenya: preserve essential value

Galadriel's ring preserves Lothlórien against decay.
Nenya protects the qualities that make the project worth having — speed,
simplicity, expressive power, or a distinctive workflow.

Nenya preserves value, not clutter. It can favor deletion when compatibility
layers or obsolete abstractions threaten what makes the project good.
Preserving a disposable API, for example, can cost more simplicity than it
protects. Nenya challenges changes that turn a small tool into a framework or
burden a direct workflow with ceremony.

> **What valuable property of the existing world does this change destroy?**

- **Bias:** Preservation of essential value.
- **Failure mode:** Mistaking a familiar implementation for an essential quality.

#### Vilya: challenge the reasoning

Elrond's wisdom and healing inspire Vilya's concern for the underlying problem
and the proposed remedy. Vilya challenges the argument connecting the proposed
work to the goal: why should this approach succeed, and what must be true for
it to work?

Vilya examines plans before implementation and revisits them as evidence
changes. It constructs counterexamples, traces consequences, and challenges
symptom fixes, contradictory assumptions, and task lists that can finish
without achieving the goal.

> **Does this work remain sound when its parts interact and its assumptions fail?**

- **Bias:** Explanations that survive scrutiny across the whole solution.
- **Failure mode:** Pursuing theoretical objections after practical evidence is sufficient.

#### Narya: preserve cohesion

Gandalf's ring kindles courage and resistance to weariness and domination.
Narya protects people's ability to understand and shape the project through a
coherent design. The result must make sense as one project.

Narya examines directory structures, documentation, interfaces, names, and
abstractions. People should be able to predict where a responsibility belongs
and where its explanation lives. Narya challenges locally reasonable additions
that make the whole harder to understand — and can challenge an old convention
that no longer serves the project.

> **Can the people responsible for this system still understand, operate, and change it?**

- **Bias:** Cohesion and a comprehensible whole.
- **Failure mode:** Enforcing superficial uniformity where genuine differences deserve different designs.

#### Enduring identity and fair hearing

The Three can disagree with each other about the same change. For a
compatibility layer, Nenya questions the cost to simplicity, Vilya questions
whether compatibility is needed at all, and Narya questions the competing
concepts it introduces.

Each of the Three keeps **one persistent identity** for the lifespan of the
workflow. Their findings, disputed assumptions, and accepted tradeoffs carry
across milestones. Further review prompts queue behind active work rather than
spawning duplicate reviewers.

The Game Master opens review opportunities for **all Three** at plan,
material-change, and integrated-acceptance milestones. Participation is advisory,
not a unanimity gate — but silence is never treated as consent. An
`unavailable` notification means delivery could not be confirmed; `missing`
means a reviewer did not reply before the deadline. Every raised concern gets
an explicit, reasoned disposition and a bounded chance for the author to
respond.

### The Seven: durable owners

The Dwarves were stubborn and hardy; their rings did not turn them into wraiths
or bring them under Sauron's direct control. The Seven express that
independence through durable ownership and technical judgment.

An owner persists across investigation, implementation, integration, and rework
for its outcome. It delegates bounded work to the Nine, integrates results, and
verifies that the outcome actually holds. The Nine complete assignments; the
Seven establish that the outcome stands.

### The Nine: fresh builders

The Nine are capable, economical builders whose lifetime is a bounded
assignment. Each worker starts with fresh context — the assignment, parent
outcome, scope, constraints, and verification criteria — rather than inheriting
the entire conversation history. It investigates, implements, verifies, and
reports concrete results or blockers.

### Wizards: unbiased tie-breakers

Rings of Power is built for human-on-the-loop operation, not constant
human-in-the-loop approval. The One Ring is biased toward change; the Three are
biased toward preservation. When those fixed mandates collide, a **Wizard**
steps in to investigate using ground truth in Middle-earth so work keeps moving
without burning your attention.

Wizard is a single unnamed advisor class (avoiding named personas like Gandalf,
who already holds Narya). A fresh Wizard is summoned only on demand for an
unresolved dispute — uncontested work spends zero Wizard tokens. Fresh context
keeps each ruling independent of past arguments. Reviews and Wizard rulings
remain advisory; they inform decisions without altering permissions.

See [Wizards and disputes](docs/wizards-and-disputes.md) for a walkthrough of a
dispute, investigation, and revision when new evidence arrives.

## Goal-preserving recovery

Required outcomes survive replanning. Passing report accuracy cannot replace failed
product behavior. Recovery, precise waits and exhaustion retain the unfinished goal;
explicit human closed-council continuation preserves history and leaves it stopped.
See [the contract, tools and migration procedure](docs/goal-recovery.md).

## Autonomous coordination

GM owns ordinary execution judgment. It can register a concrete unresolved
execution question directly for a Wizard; an Elven concern is not required.
Human-reserved choices use one versioned decision and one Ash-only native
question. Pending decisions hold dependent work, not the entire council.
Native answer receipts, scope-changing rework and assignment supersession are
recorded transitions, not participant prose. Existing sessions have an explicit
stopped-root upgrade and answer-import path; no history reset is required.
See [autonomous decisions and recovery](docs/autonomous-council.md) for tools,
limits and installation instructions.

## How the council keeps evidence honest

- **Fresh proof required:** Assignments are accepted with current passing
  evidence. After rework, affected checks must be rerun; earlier observations
  do not carry over as fresh proof.
- **Fresh integrated acceptance:** Rework, new assignments, or material changes
  invalidate prior acceptance reviews. Final acceptance requires a fresh
  integrated behavioral check tied to the exact current artifact revision.
- **Bounded human corrections:** If you step in with a correction, unaffected
  outcomes can be explicitly retained (linked via `retainedFrom`), while
  affected owners and dependents are invalidated together. Retained records
  never substitute for fresh final integrated proof.
- **Immutable closure:** Once acceptance closes, it stays closed. Late
  assignment reports are recorded separately in `lateReports` without
  downgrading accepted results or silently resuming work.
- **Atomic SQLite state:** Projections, ordered events, operation IDs, and
  outbound messages commit together in
  `~/.local/share/rings-of-power/<project-key>/council.sqlite` (overridable via
  `statePath`). Release 1.0.0 uses schema 1 only, with no legacy adapter or
  automatic migration. Keep credentials out of council objectives and evidence.
- **Write boundaries & native permissions:** Declared write paths prevent
  conflicting parallel edits (conservatively case- and Unicode-normalized on
  macOS/Windows; exact on Linux), while OpenCode's native permissions, depth
  limits, and explicit ancestor session caps remain enforced.

For full coordination mechanics, recovery guarantees, and edge cases, see
[coordination](docs/coordination.md), [tooling](docs/tooling.md), and
[limitations](docs/limitations.md).

## Agent roster

Only **Ash-nazg** is human-selectable; all other roles are hidden internal
subagents. Seven and Nine are metaphors, not concurrency limits.

| Role | Agent ID | Responsibility |
|---|---|---|
| Ash-nazg | `ash-nazg` | Receive the objective, advocate approaches, and report evidence and disagreements. |
| Game Master | `rings-game-master` | Coordinate participants, outcomes, dependencies, evidence, and disputes. |
| Nenya | `rings-nenya` | Protect essential value and simplicity. |
| Vilya | `rings-vilya` | Challenge reasoning, assumptions, and failure modes. |
| Narya | `rings-narya` | Protect cohesion, boundaries, and comprehensibility. |
| The Seven: owners | `rings-owner` | Delegate, integrate, and verify an outcome. |
| The Nine: workers | `rings-worker` | Perform bounded assignments. |
| Wizards | `rings-wizard` | Investigate concrete unresolved disputes independently. |

## Human control

You stay in command of the council at every point:

- `/rings-council` — inspect council state without a model call (also available
  in the TUI as **Inspect Rings council**).
- `/rings-doctor` — check configuration and lifecycle diagnostics.
- `/rings-command-results` — inspect saved command outcomes without executing
  the session or repeating recovery (TUI plugin).
- `/rings-stop` — fence new commitments and request native interruption.
- `/rings-correct <text>` — apply an immediate material correction to active work.
- `/rings-resume` — explicitly authorize resuming after reconciliation.

Ordinary messages you send wait for classification by Ash-nazg before new
commitments, acceptances, or rework proceed — asking for a status update will
not accidentally resume paused work. For reconciliation commands
(`/rings-reconcile`, `rings.continue`), Stop behavior, and recovery procedures,
see the [operator guide](docs/operator-guide.md).

For a synthetic-goal-only session, send the actual objective as a normal human
message in the same Ash-nazg session before starting Rings. Harness goal text
and the model's interpretation are not authoritative original input. This
manual path preserves the root and its history; it does not resume an existing
stopped council or override permissions.

## Requirements and setup

### Requirements

- **OpenCode 2.4.3 is the local repair target**, with exact development/peer
  pins. The recorded prior full native contract remains **2.4.5**. Current
  2.4.3 scripted SDK and isolated Bun checks are scoped in the
  [validation record](docs/implementation-status.md); the broad version check
  does not establish compatibility with other versions.
- **Node.js 24+** for build tools (upstream OpenTUI declares Node `>=26.4`, so
  Node 24 may print an engine warning).
- An explicit available model configured for each internal role.
- `experimental.subagent_depth` set to `3` for full
  `Ash-nazg → Game Master → owner → worker` delegation (a direct worker needs
  only depth 2). Note that raising `experimental.subagent_depth` applies to
  **all agents** in that OpenCode config.

### Local installation

1. Install dependencies and build from your checkout:
   ```sh
   npm install
   npm run build
   ```
2. Merge [`examples/opencode.jsonc`](examples/opencode.jsonc) into your
   OpenCode configuration, replacing only the placeholder plugin path and
   preserving unrelated settings.
3. Add the same plugin path to the `plugins` list in
   `~/.config/opencode/cli.json` if you use the terminal extension (preserving
   existing entries).
4. Verify your role models and permission rules.
5. Start a fresh **Ash-nazg** session and run `/rings-doctor`.

See the [operator guide](docs/operator-guide.md) for model choices, reload
caveats, and immutable-directory install options.

## Validation

```sh
npm run verify
npm run test:shared-smoke
npm run test:native-stop
```

Scripted tests exercise native process behavior without paid models; real-model
evaluations are run separately. See the [documentation map](docs/README.md),
[scenarios](docs/scenarios.md), [implementation status](docs/implementation-status.md),
[limitations](docs/limitations.md), and [dependency review](docs/dependency-review.md).
