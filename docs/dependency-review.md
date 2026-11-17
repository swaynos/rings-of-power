# Dependency review

This is a development review, not a security approval.
No dependency version was changed by this review.

## Observed tree

The checked lockfile pins the OpenCode contract to `2.3.0` and Effect to `4.1.0`.
A prior development audit (`npm audit --json`) reported 25 moderate and 6 high
affected packages. These are historical observations, not a fresh audit.
These counts include propagated dependency findings; they are not 31 distinct
root vulnerabilities.

The directly reported advisory roots were:

| Package in this tree | Advisory | Reported issue |
|---|---|---|
| `gitlab-ai-provider`'s nested `zod@3.25.76` | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) | Memory exhaustion while validating oversized constrained collections |
| `glob@13.0.5` and nested `glob@10.5.0` | [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | Traversal continuing after an abort or timeout |
| `minimatch@10.2.5` and nested `minimatch@9.0.9` | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Denial of service through glob-pattern amplification |

The six high package entries propagate from the nested Zod finding through
`gitlab-ai-provider`, OpenCode core, server, simulation, and SDK.
The separate top-level `zod@4.6.7` does not remove that nested version.

## Exposure and limits

Rings uses Effect schemas, not Zod, for its own contracts.
The earlier live sample used the OpenAI Responses route, not GitLab.
This narrows the exercised paths; it does not prove the whole host unaffected.
OpenCode utilities also include package-install and filesystem traversal paths.

The plugin package ships no bundled OpenCode host. It uses host-supplied peer
dependencies. The SDK is a development dependency.
An audit that omits development dependencies does not certify the running
OpenCode host or erase these development risks.

The OpenTUI dependency also declares a newer Node engine than the Node 24 test
environment. The tested non-TUI SDK paths pass. TUI compatibility under that
environment is not established.

## Release action

Before release:

1. Recheck the lockfile against current advisories.
2. Confirm reachable paths in the intended host and deployment.
3. Select a compatible upstream fix or record explicit risk acceptance.
4. Re-run the current package, workflow, and stop tests after any dependency
   change.

Do not run an automatic upgrade across the pinned host contract.
Do not force a major Zod override into the GitLab provider without compatibility
evidence.

The dependency release gate remains open.
