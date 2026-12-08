# Dependency boundaries

The candidate pins OpenCode core, plugin, schema, and SDK development packages to **2.4.3**, with Effect **4.1.0**. The native minimum is 2.4.3. The complete ported suite ran with those dependencies on Proteus; its isolated service and terminal checks used the installed OpenCode **2.4.5** executable. The local 2.4.3 service also passed the actual cold-store repair and three original-root recovery admissions. These observations are not a complete 2.4.3 service compatibility matrix or a guarantee for future releases.

The permission adapter also uses an installed OpenCode internal permission-policy export. Its path, ABI, ordered matching, hard-deny behavior, and hooks need revalidation on an upgrade. Do not infer compatibility from the public plugin interface or a later version number alone.

The coordination store uses built-in Node SQLite. Build tooling declares Node >=24. The upstream OpenTUI dependency declares Node >=26.4 and produces an engine warning on the Node 24 runner. Installed native terminal behavior and the build runner are separate validation boundaries.

Native OpenCode owns model connections and credentials. Rings does not create a new network listener or credential store. The TUI uses the connected native client and a location-scoped council RPC. Stores and traces can still contain sensitive objectives and evidence; restrict access and redact them before sharing.

## Known audit findings

The current Proteus audit for the 2.4.3 dependency set reports **30 upstream findings: 16 moderate, 6 high, and 8 critical**. The earlier 2.4.5 audit reported 27 findings. This is not a clean audit. Several package findings reflect transitive propagation. Cross-spawn advisories concern Windows command execution; the observed host is macOS. Other findings remain relevant to upstream package and provider functionality. These qualifications are not proof of non-exploitability. Current evidence: `.artifacts/ported-local-repairs-20261208/dependency-audit.json`.

No complete automatic fix for the pinned OpenCode dependency set was reported by npm. Do not apply a broad dependency update without checking the native contract. Passing process tests do not clear an upstream advisory or the Node engine warning.

Keep the exact audit and runtime validation evidence in `implementation-status.md`. Recheck dependencies and installed bytes for the final candidate. A content SHA identifies packaged bytes; it does not establish that those dependencies are safe or that a healthy service loaded a fresh ESM module graph.

The lockfile uses public npm registry URLs for its public packages. The portability repair replaced machine-specific Artifactory URLs without changing package versions or integrity hashes. Installs retain integrity checking and do not require copying another host's registry credentials.
