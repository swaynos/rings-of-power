# References and evidence status

The [original architecture](reference/original-architecture.md) is the
historical design source. Its dated claims, model prices, version observation,
and external links remain unchanged. They are not proof of project behavior.

The maintained specification records intended requirements. No runtime
acceptance test has yet established that the harness enforces them.

| Source | Access and version | Supports | Limit |
|---|---|---|---|
| [OpenCode plugin overview](https://opencode.ai/docs/build/plugins) | Checked November 15, 2026; page version not stated | Server plugins provide tools, hooks, integrations, commands, and agents; compatible versions should be tested | Does not establish this project's enforcement or plugin compatibility |
| [OpenCode agents](https://opencode.ai/docs/agents/) | Checked November 15, 2026; page version not stated | Agent selection, model selection, permissions, and request overlays | Validate effective behavior against the pinned release |
| [OpenCode instructions](https://opencode.ai/docs/instructions/) | Cited by source; not independently checked for this baseline | Source claims about instruction discovery | Inspect actual instruction sources |
| [OpenCode compaction](https://opencode.ai/docs/compaction/) | Cited by source; not independently checked for this baseline | Source claim that compaction is lossy | A summary is not an authoritative task record |
| [OpenCode API](https://opencode.ai/docs/api) | Cited by source; not independently checked for this baseline | Source claims about interruption and usage events | Test the selected release and connection |
| [OpenCode v2 migration](https://opencode.ai/docs/migrate-v1/) | Cited by source; not independently checked for this baseline | Source claims about v2 configuration and integration differences | Consult current v2 documentation before implementation |
| [OpenCode models](https://opencode.ai/docs/models/) | Cited by source; not independently checked for this baseline | Source claims about model and variant configuration | Verify the effective model catalog and requests |
| [OpenCode permissions](https://opencode.ai/docs/permissions/) and [policies](https://opencode.ai/docs/policies/) | Cited by source; not independently checked for this baseline | Source claims about permission boundaries | Tool rules alone are not host isolation; test effective policy |
| [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/) | Checked November 15, 2026; page version not stated | Plugin storage, hooks, sessions, and lifecycle | Interface availability does not prove control enforcement or crash behavior |
| [Promise storage interface 2.3.0](https://unpkg.com/@opencode/plugin@2.3.0/dist/promise/storage.d.ts) and [Effect storage interface 2.3.0](https://unpkg.com/@opencode/plugin@2.3.0/dist/effect/storage.d.ts) | Checked November 15, 2026 | `get`, `set`, `remove`, and `scan`; no exposed transaction or conditional update | Does not establish individual write crash guarantees |
| [OpenCode Effect plugins](https://opencode.ai/docs/build/plugins/effect) | Checked November 15, 2026; page version not stated | Effect plugin lifecycle, provided runtime, and managed storage | Shared semaphore behavior remains a project integration test |
| [OpenCode CLI](https://opencode.ai/docs/cli) | Checked November 15, 2026; page version not stated | Shared server and standalone server modes | One PC does not imply one server process |
| [OpenCode client](https://opencode.ai/docs/build/client) | Checked November 15, 2026; page version not stated | Event subscriptions are live-only and do not replay missed events | Recovery must inspect persistent records |
| [OpenCode core package 2.3.0](https://unpkg.com/@opencode/core@2.3.0/package.json) | Checked November 15, 2026 | Node.js, Bun, and Workers runtime adapters | Does not identify the runtime embedded in an installed executable |
| [ASD-STE100 Issue 9](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf) | Cited by source; not independently checked for this baseline | Source for the practical sentence-length distinction | House style is not a certification claim |
| [GPT-6 Astra](https://developers.openai.com/api/docs/models/gpt-6-astra), [GPT-6.1 Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol), [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | Source reports price check on November 14, 2026; not independently checked for this baseline | Historical model choices, pricing, and route claims | Verify availability, variants, tool calling, and actual connection prices |

The initial model names and reasoning settings are design choices. The
availability of those names, their variants, and their behavior are
connection-specific assumptions until tested. The source's package version
`2.2.5` is a metadata observation, not an end-to-end result.

The local CLI reported OpenCode `2.3.0`. Its active model catalog listed the
planned models and variants. This is an availability observation, not evidence
of actual request routes, usage accounting, or project acceptance.
