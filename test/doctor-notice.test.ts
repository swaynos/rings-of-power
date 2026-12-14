import test from "node:test";
import assert from "node:assert/strict";
import { findDoctorVersion } from "../integration/doctor-notice.js";

const notice = (release: string, version = "2.4.3") => `## Rings Doctor: OK\nRelease: ${release}\nSchema: 1 (current only); decisions contract: 1\nOpenCode: ${version}\n`;

test("native smoke matches the installed exact release, including newer package versions", () => {
  assert.equal(findDoctorVersion({ data: [{ type: "synthetic", payload: { text: notice("1.1.0") } }] }, "1.1.0"), "2.4.3");
  assert.equal(findDoctorVersion(notice("1.0.0"), "1.1.0"), undefined);
  assert.equal(findDoctorVersion(notice("1.1.01"), "1.1.0"), undefined);
  assert.equal(findDoctorVersion(notice("1.0.0"), "1.0.0"), "2.4.3");
});

test("native smoke still rejects unsupported hosts, wrong schema and unrelated inbox content", () => {
  assert.equal(findDoctorVersion(notice("1.1.0", "1.9.9"), "1.1.0"), undefined);
  assert.equal(findDoctorVersion(notice("1.1.0").replace("Schema: 1", "Schema: 2"), "1.1.0"), undefined);
  assert.equal(findDoctorVersion({ data: ["Release: 1.1.0", "other notice"] }, "1.1.0"), undefined);
});
