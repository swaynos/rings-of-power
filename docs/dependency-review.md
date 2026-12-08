# Dependency boundaries

The candidate pins OpenCode plugin, schema, and SDK development packages to **2.4.5**, with Effect **4.1.0**. OpenCode 2.4.5 is the tested native contract. The broad V2 version check is not a guarantee for future releases.

The permission adapter also uses an installed OpenCode internal permission-policy export. Its path, ABI, ordered matching, hard-deny behavior, and hooks need revalidation on an upgrade. Do not infer compatibility from the public plugin interface or a later version number alone.

The coordination store uses built-in Node SQLite. Build tooling declares Node >=24. The upstream OpenTUI dependency declares Node >=26.4 and produces an engine warning on the Node 24 runner. Installed native terminal behavior and the build runner are separate validation boundaries.

Native OpenCode owns model connections and credentials. Rings does not create a new network listener or credential store. The TUI uses the connected native client and a location-scoped council RPC. Stores and traces can still contain sensitive objectives and evidence; restrict access and redact them before sharing.

## Known audit findings

The recorded Proteus audit reports **27 upstream findings: 13 moderate, 6 high, and 8 critical**. This is not a clean audit. Several package findings reflect transitive propagation. Cross-spawn advisories concern Windows command execution; the observed host is macOS. Other findings remain relevant to upstream package and provider functionality. These qualifications are not proof of non-exploitability.

No complete automatic fix for the pinned OpenCode dependency set was reported by npm. Do not apply a broad dependency update without checking the native contract. Passing process tests do not clear an upstream advisory or the Node engine warning.

Keep the exact audit and runtime validation evidence in `implementation-status.md`. Recheck dependencies and installed bytes for the final candidate. A content SHA identifies packaged bytes; it does not establish that those dependencies are safe or that a healthy service loaded a fresh ESM module graph.
