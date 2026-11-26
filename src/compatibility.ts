export const compatibility = {
  minimum: "2.3.0",
  tested: "2.3.0",
  effect: "4.1.0",
} as const;

// Admission policy, not a claim that future host contracts have been verified.
export function isSupportedOpenCodeVersion(version: string): boolean {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?(?:\+.*)?$/.exec(version.trim());
  if (match === null) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (major !== 2) return major > 2;
  if (minor !== 3) return minor > 3;
  return patch > 0 || match[4] === undefined;
}
