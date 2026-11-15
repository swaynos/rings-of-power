# Runtime integration

The target runtime is OpenCode v2. Native configuration and a small server
plugin are the intended integration. The plugin's exact enforcement boundaries
must be demonstrated against a pinned release.

## Runtime and persistence

Server plugins run inside the OpenCode server. The checked `2.3.0` core package
contains Node.js, Bun, and Workers adapters. That package alone does not prove
which runtime a particular packaged executable embeds. Development tools can
use a different runtime from the plugin host.

Use the Effect plugin interface and a shared one-permit semaphore for
protected updates. Test the exact API and sharing mechanism against the pinned
host. See [persistence](persistence.md) for scope and recovery rules.

The initial deployment uses the normal shared OpenCode server on one PC.
Multiple independent servers writing the same records are not supported.
This restriction does not prohibit remote model providers.

## Models and routing

These are initial choices, not measured optima.

| Responsibility | Initial model | Reasoning | Activation |
|---|---|---|---|
| One Ring | GPT-6 Astra | High | Planning, human interaction, consequential decisions, final assessment |
| Difficult orchestration decision | GPT-6 Astra | Max | A specific decision that justifies more effort |
| General execution | GPT-6.1 Sol | Medium | Work requiring substantial judgment |
| Nenya | GPT-6.1 Sol | Medium | Ambiguous intent or state reconciliation |
| Vilya | GPT-6.1 Sol | High | Integration recovery |
| Narya | GPT-6.1 Sol | High | Stalled approach review |
| Bounded execution | GPT-6 Luna | Max | Narrow work with economical acceptance checks |
| Specialist trial | GPT-6.1 Terra | Medium | Visual, interaction, and writing work |
| Difficult independent review | GPT-6.1 Sol | High | Consequential or ambiguous review |

- **MODEL-001:** The system MUST explicitly select the effective model and
  reasoning variant for each profile. It MUST reject unavailable models and
  unknown variants visibly. It MUST NOT silently substitute a model.
- **MODEL-002:** The integration MUST verify actual request settings, tool
  format, and usage reporting. Profile labels alone are insufficient evidence.
- **MODEL-003:** The initial OpenAI worker integration MUST use a Responses
  API route. Required tool-calling behavior MUST be checked for the selected
  models and connection.
- **MODEL-004:** Routing MUST remain independent of role names. A second
  provider MAY be added after its model, connection, role, and evaluation are
  specified.
- **MODEL-005:** Luna MUST initially use max reasoning. If misunderstanding or
  unresolved ambiguity causes failure, the One Ring MUST escalate with
  evidence rather than run an automatic chain of identical attempts.

Prefer deterministic tools when reliable. Use Sol medium for substantive
interpretation, Sol high for difficult recovery or review, and Astra max for a
specific high-stakes orchestration decision. Return Astra to high afterward.
Terra coding trials are allowed, but the design does not presume it is the
preferred coding model.

The source lists model identifiers and prices as of November 14, 2026. Check
the actual catalog, reasoning variants, route, and applicable prices before
use. Lower unit prices do not establish lower cost per accepted task.

## Permissions and controls

- **RUN-001:** Profiles MUST have explicit permissions. Worker subagent
  creation MUST be denied initially and tested.
- **RUN-002:** The integration MUST protect credentials, configuration, and
  authoritative task records from unauthorized worker changes. It MUST use
  process or environment isolation where tool rules are insufficient.
- **RUN-003:** The control layer MUST connect execution to OpenCode-managed
  metadata, validate messages, enforce dispatch limits, track evidence
  references, and manage cancellation and stale results.
- **RUN-004:** The project MUST pin tested OpenCode and plugin versions. It
  MUST test effective configuration and installed integration behavior.
- **RUN-005:** The integration MUST use ordinary code for routine counting,
  message validation, and state enforcement rather than an LLM supervisor.

Application permissions are not operating-system isolation. Host shell access
can carry the host user's authority. Child permissions must not be assumed to
inherit the parent's restrictions.

Selecting a primary agent does not necessarily change its session's selected
model. The checked v2 agent documentation states that per-agent request
overlays are not yet sent by the session runner. Client event subscriptions
are live-only and do not replay missed events. HTTP hooks do not observe
WebSocket model traffic. Validate the applicable behavior against the pinned
release rather than relying on labels, missed events, or one transport.

## Capability validation

All statuses below are **unverified for this project**. An integration point is
a candidate, not proof of enforcement.

| Required capability | Candidate integration point | Evidence needed |
|---|---|---|
| Explicit model and variant | Agent and provider configuration | Captured effective request settings |
| Assignment and result validation | Server plugin tools and hooks | Rejection and routing tests |
| Dispatch and worker limit | Plugin and session controls | Concurrent dispatch tests |
| Permission enforcement | Agent permissions, policies, and isolation | Deliberate prohibited-action tests |
| Usage accounting | Provider usage events and instrumentation | Reconciliation against actual requests |
| Budget enforcement | Request interception and provider limits | Pre-request rejection and in-flight bounds |
| Cancellation | Session interruption and process management | Active worker and tool termination tests |
| Managed storage | Plugin storage API | Persistence, scope, failed and uncertain write tests |
| Update coordination | Shared Effect semaphore | Concurrent handlers and plugin instances use one coordinator |
| Reload handover | Plugin lifecycle and coordinator | Old and new controllers cannot write concurrently |
| Recovery | Native session inspection and metadata | Interrupted-run and missing-record reconciliation tests |

The source records an installed package reporting version `2.2.5`. That is a
historical metadata observation, not a tested project pin.
