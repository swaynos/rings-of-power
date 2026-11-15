# References and evidence status

The [original architecture](reference/original-architecture.md) is the
historical design source. Its dated claims, model prices, version observation,
and external links remain unchanged. They are not proof of project behavior.

The maintained specification records intended requirements. No runtime
acceptance test has yet established that the harness enforces them.

| Source | Access and version | Supports | Limit |
|---|---|---|---|
| [OpenCode plugin overview](https://opencode.ai/docs/build/plugins) | Checked November 15, 2026; page version not stated | Server plugins provide tools, hooks, integrations, commands, and agents; compatible versions should be tested | Does not establish this project's enforcement or plugin compatibility |
| [OpenCode agents](https://opencode.ai/docs/agents/) | Cited by source; not independently checked for this baseline | Source claims about sessions, steps, and model assignment | Validate effective behavior against the pinned release |
| [OpenCode instructions](https://opencode.ai/docs/instructions/) | Cited by source; not independently checked for this baseline | Source claims about instruction discovery | Inspect actual instruction sources |
| [OpenCode compaction](https://opencode.ai/docs/compaction/) | Cited by source; not independently checked for this baseline | Source claim that compaction is lossy | A summary is not an authoritative task record |
| [OpenCode API](https://opencode.ai/docs/api) | Cited by source; not independently checked for this baseline | Source claims about interruption and usage events | Test the selected release and connection |
| [OpenCode v2 migration](https://opencode.ai/docs/migrate-v1/) | Cited by source; not independently checked for this baseline | Source claims about v2 configuration and integration differences | Consult current v2 documentation before implementation |
| [OpenCode models](https://opencode.ai/docs/models/) | Cited by source; not independently checked for this baseline | Source claims about model and variant configuration | Verify the effective model catalog and requests |
| [OpenCode permissions](https://opencode.ai/docs/permissions/) and [policies](https://opencode.ai/docs/policies/) | Cited by source; not independently checked for this baseline | Source claims about permission boundaries | Tool rules alone are not host isolation; test effective policy |
| [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/) | Cited by source; not independently checked for this baseline | Candidate hooks and server integration | Hook availability does not prove control enforcement |
| [ASD-STE100 Issue 9](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf) | Cited by source; not independently checked for this baseline | Source for the practical sentence-length distinction | House style is not a certification claim |
| [GPT-6 Astra](https://developers.openai.com/api/docs/models/gpt-6-astra), [GPT-6.1 Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol), [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | Source reports price check on November 14, 2026; not independently checked for this baseline | Historical model choices, pricing, and route claims | Verify availability, variants, tool calling, and actual connection prices |

The initial model names and reasoning settings are design choices. The
availability of those names, their variants, and their behavior are
connection-specific assumptions until tested. The source's package version
`2.2.5` is a metadata observation, not an end-to-end result.
