# The Rings of Power

The Rings of Power is a proposed outcome-driven multi-agent system built on
OpenCode v2. A human directs the One Ring, an orchestration agent that can work
directly or delegate bounded assignments.

Rings extends OpenCode. It uses native execution records and managed plugin
storage. The target design does not create a separate Rings database.

The central hypothesis is that selective delegation can improve outcomes when
clear assignments, durable evidence, and controlled coordination justify its
cost. The project must test that hypothesis against capable single-agent
baselines.

The Three provide exceptional recovery and reconciliation functions. The Seven
are specialist resource workshops. The Nine are bounded workers. These names
do not prescribe agent counts or concurrent worker limits.

**Status:** An uncommitted development preview uses a separate SQLite ledger.
That preview is superseded by the target design. The OpenCode plugin, dispatch,
verification enforcement, and recovery integration are not yet implemented.
Do not use the preview to enforce security or spending limits.
See the [documentation map](docs/README.md), the
[architecture](docs/architecture.md), and the [roadmap](docs/roadmap.md).

## Superseded development preview

The existing preview code requires Node.js 24 or later. This requirement does
not describe the OpenCode server runtime. The preview has no third-party
runtime dependencies.

```sh
npm test
npm run check
node src/cli.js doctor
```

The ledger supports preliminary goal revisions, assignment reservations,
session binding, result deduplication, check records, and cancellation requests.
It is not an OpenCode integration. It does not launch workers, verify evidence
references, enforce authority, reconcile processes, or provide a hard budget.
The preview CLI's `status` command reads a goal from that separate database.
`RINGS_DB` selects its path. These settings do not describe the target design.
