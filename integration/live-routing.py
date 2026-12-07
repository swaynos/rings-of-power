"""Opt-in paid role-selection smoke. Uses fresh scratch data and existing CLI auth."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.parse import urlencode

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--candidate", action="store_true",
                    help="Load this checkout under a distinct plugin ID, disabling the installed Rings plugin in this scratch project.")
parser.add_argument("--seconds", type=int, default=240)
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
base = Path(tempfile.mkdtemp(prefix="rings-live-routing-", dir=Path(tempfile.gettempdir()) / "opencode")).resolve()
project = base / "project"
project.mkdir()
(project / "alpha.json").write_text(json.dumps({"values": [4, 7, 9], "expectedSum": 20}))
(project / "beta.json").write_text(json.dumps({"values": [2, 5, 8], "expectedSum": 15}))
config = {
    "$schema": "https://opencode.ai/config.json",
    "experimental": {"subagent_depth": 2},
    "permissions": [
        {"action": "*", "resource": "*", "effect": "deny"},
        {"action": "subagent", "resource": "*", "effect": "allow"},
        # Permit the native tool-level read check. The blanket deny still
        # blocks external_directory, so reads stay within the scratch project.
        {"action": "read", "resource": "*", "effect": "allow"},
    ],
    "agents": {name: {"steps": 8} for name in ["ash-nazg", "rings-owner", "rings-worker"]},
}
if args.candidate:
    wrapper = base / "candidate-plugin"
    wrapper.mkdir()
    (wrapper / "index.ts").write_text(
        "import plugin from " + json.dumps((root / "dist/src/plugin.js").as_uri()) + ";\n"
        'export default { ...plugin, id: "rings-routing-candidate" };\n')
    config["plugins"] = ["-rings-of-power", str(wrapper)]
(project / "opencode.json").write_text(json.dumps(config, indent=2))
query = "?" + urlencode({"location[directory]": str(project)})


def api(method, path, data=None):
    command = ["opencode", "api", method, path]
    if data is not None:
        command += ["--data", json.dumps(data)]
    result = subprocess.run(command, cwd=project, capture_output=True, text=True, timeout=30, check=True)
    return json.loads(result.stdout) if result.stdout.strip() else None


session_id = None
family = []
try:
    plugin_id = "rings-routing-candidate" if args.candidate else "rings-of-power"
    ready_by = time.monotonic() + 20
    while True:
        plugins = api("GET", "/api/plugin" + query)["data"]
        selected = next((p for p in plugins if p["id"] == plugin_id), None)
        if selected and selected["state"]["status"] == "active":
            break
        assert not selected or selected["state"]["status"] != "failed", selected
        assert time.monotonic() < ready_by, "Plugin activation readiness timed out"
        time.sleep(.25)
    if args.candidate:
        assert not any(p["id"] == "rings-of-power" and p["state"]["status"] == "active" for p in plugins)
    profiles = {p["id"]: p for p in api("GET", "/api/agent" + query)["data"]}
    for role in ["ash-nazg", "rings-owner", "rings-worker"]:
        assert profiles[role].get("model"), "Configure a model for " + role
    session_id = api("POST", "/api/session", {
        "title": "Rings routing smoke (read-only scratch)",
        "agent": "ash-nazg", "location": {"directory": str(project)},
    })["data"]["id"]
    (base / "intent.json").write_text(json.dumps({"sessionID": session_id, "project": str(project),
                                                 "candidate": args.candidate, "outcome": "unknown"}))
    api("POST", "/api/session/" + session_id + "/command", {"name": "rings-doctor", "text": ""})
    api("POST", "/api/session/" + session_id + "/prompt", {"text": (
        "Perform this read-only delegation acceptance test. Delegate ownership of the complete verification outcome "
        "to one durable outcome owner. That owner must delegate the independent alpha.json and beta.json checks "
        "to fresh bounded builders, integrate their evidence, and report whether both declared sums are correct. "
        "Choose the appropriate advertised agent profiles yourself; do not override their models. "
        "Each builder should read its assigned JSON, compute the sum, and compare it with expectedSum. "
        "Read only files in this scratch project. Do not edit, use shell, commit, or access external services. "
        "Wait for the delegated results before the final conclusion. Report both sums and whether their combined sum is 35."
    )})
    deadline = time.monotonic() + args.seconds
    idle_since = None
    while time.monotonic() < deadline:
        sessions = api("GET", "/api/session" + query + "&limit=100")["data"]
        by_id = {s["id"]: s for s in sessions}
        family_ids = {session_id}
        while True:
            expanded = family_ids | {s["id"] for s in sessions if s.get("parentID") in family_ids}
            if expanded == family_ids:
                break
            family_ids = expanded
        family = [by_id[i] for i in family_ids if i in by_id]
        active = api("GET", "/api/session/active")["data"]
        active_ids = set(active) if isinstance(active, dict) else {
            item if isinstance(item, str) else item.get("id", item.get("sessionID")) for item in active}
        if not (family_ids & active_ids):
            idle_since = idle_since or time.monotonic()
            if time.monotonic() - idle_since >= 1:
                break
        else:
            idle_since = None
        time.sleep(.5)
    else:
        raise AssertionError("Bounded live routing test timed out")
    exports = {s["id"]: api("GET", "/api/experimental/session/" + s["id"] + "/export")["data"] for s in family}
    owners = [s for s in family if s.get("agent") == "rings-owner" and s.get("parentID") == session_id]
    assert owners, "Coordinator did not select an outcome owner"
    workers = [s for s in family if s.get("agent") == "rings-worker"
               and s.get("parentID") in {owner["id"] for owner in owners}]
    assert len(workers) >= 2, "Owner did not select two bounded builders"
    for child in owners + workers:
        expected = profiles[child["agent"]]["model"]
        actual = [m["model"] for m in exports[child["id"]]["messages"] if m["type"] == "assistant"]
        assert actual and all(m["id"] == expected["id"] and m["providerID"] == expected["providerID"]
                              and m.get("variant") == expected.get("variant") for m in actual), (child, actual)
        assert child.get("outcome") == "succeeded", child
    read_files = {
        Path(c.get("state", {}).get("input", {}).get("path", "")).name
        for worker in workers for m in exports[worker["id"]]["messages"]
        if m["type"] == "assistant" for c in m.get("content", [])
        if c.get("type") == "tool" and c.get("name") == "read"
        and c.get("state", {}).get("status") == "completed"
    }
    assert {"alpha.json", "beta.json"}.issubset(read_files), read_files
    assert json.loads((project / "alpha.json").read_text()) == {"values": [4, 7, 9], "expectedSum": 20}
    assert json.loads((project / "beta.json").read_text()) == {"values": [2, 5, 8], "expectedSum": 15}
    parent_text = "\n".join(c.get("text", "") for m in exports[session_id]["messages"]
                            if m["type"] == "assistant" for c in m.get("content", []) if c["type"] == "text")
    for value in ["20", "15", "35"]:
        assert value in parent_text, "Missing integrated result: " + value
    result = {"passed": True, "sessionID": session_id, "candidate": args.candidate,
              "family": [{k: s.get(k) for k in ["id", "parentID", "agent", "model", "outcome"]} for s in family],
              "parentText": parent_text}
    (base / "results.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2), flush=True)
finally:
    if session_id:
        # Stop only owned test sessions; never retry an unknown prompt submission.
        for item in [*family, {"id": session_id}]:
            try:
                api("POST", "/api/session/" + item["id"] + "/interrupt", {"resume": False})
            except (subprocess.SubprocessError, ValueError):
                pass
    print("ARTIFACTS", base, flush=True)
