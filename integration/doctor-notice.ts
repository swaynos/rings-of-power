import { isSupportedOpenCodeVersion } from "../src/plugin.js";

/** Match the installed package's exact release, not the last published test fixture. */
export function findDoctorVersion(value: unknown, expectedRelease: string): string | undefined {
  if (typeof value === "string") {
    if (!value.includes("## Rings Doctor:") || !value.includes("Schema: 1 (current only)")) return;
    if (/^Release: ([^\r\n]+)$/m.exec(value)?.[1] !== expectedRelease) return;
    const version = /^OpenCode: ([^\s]+)\s*$/m.exec(value)?.[1];
    return version && isSupportedOpenCodeVersion(version) ? version : undefined;
  }
  const children = Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value) : [];
  for (const child of children) {
    const version = findDoctorVersion(child, expectedRelease);
    if (version) return version;
  }
  return undefined;
}
