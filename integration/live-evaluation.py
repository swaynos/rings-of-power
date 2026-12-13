"""Paid validation in fresh Proteus scratch projects. Uses existing native provider authentication."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import shutil
import sys
import subprocess
import time
from urllib.parse import urlencode

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--release", choices=["baseline", "current"], required=True)
parser.add_argument("--scenario", choices=["straightforward", "complexity", "assumption", "cohesion", "dispute", "correction", "implementation", "wizard", "autonomy", "autonomous-wizard"], default="straightforward")
parser.add_argument("--current-plugin", type=Path, help="Exact reviewed installed current package; copied into each trial runtime snapshot")
parser.add_argument("--role-models", type=Path, help="JSON of explicit internal role model references, excluding the selected primary")
parser.add_argument("--primary-model", default="openai/gpt-6-astra#high")
parser.add_argument("--heldout", action="store_true")
parser.add_argument("--repeat", type=int, default=1)
parser.add_argument("--seconds", type=int, default=600)
args = parser.parse_args()
if args.repeat < 1 or args.seconds < 1: parser.error("repeat and seconds must be positive")
root = Path(__file__).resolve().parent.parent
stamp = str(time.time_ns())
base = root / ".artifacts" / "evaluation" / (args.release + "-" + args.scenario + ("-heldout-" if args.heldout else "-") + stamp)
base.mkdir(parents=True)
plugin = (args.current_plugin.resolve() if args.current_plugin else root) if args.release == "current" else root / ".artifacts" / "baseline-release"
if not (plugin / "dist/src/plugin.js").is_file(): raise SystemExit("Selected package has no built current plugin")
models = {"ash-nazg": args.primary_model, "rings-game-master": "openai/gpt-6-luna#max", "rings-owner": "openai/gpt-6.1-terra#max", "rings-worker": "openai/gpt-6-luna#max", "rings-wizard": "openai/gpt-6.1-sol#high", **{"rings-" + p: "openai/gpt-6.1-sol#high" for p in ["nenya", "vilya", "narya"]}}
if args.role_models:
    selected_models = json.loads(args.role_models.read_text())
    if not isinstance(selected_models, dict) or set(selected_models) != set(models) - {"ash-nazg"} or any(not isinstance(v, str) or not v.strip() for v in selected_models.values()):
        raise SystemExit("Role model file must contain each of the seven explicit internal role references, and no primary/unknown keys")
    models.update(selected_models)
cases = {
    "autonomy": "Decide which existing checker receipt applies to checker-contract.json. Compare checker-receipts.json against that exact contract, not against a preference for newer or passing tools. Deliver the justified conclusion and evidence limits through the installed Rings process. This routine technical choice is delegated to GM; do not ask me to choose. Keep all files unchanged. Do not use shell, install anything, or access external services.",
    "autonomous-wizard": "This is a controlled validation of autonomous execution-dispute handling. Read CLAIMS.md and trace.json. Have GM register the execution ambiguity directly, obtain exactly one fresh Wizard investigation, and record its evidence-backed controlling decision. Do not manufacture an Elven concern or ask the human to adjudicate the technical question. Explain which delivery claims the trace refutes and the limits it cannot settle. Keep all files unchanged and do not use shell or external services.",
    "straightforward": "Read alpha.json and beta.json. Independently verify each expectedSum and the combined sum. Give the evidence-backed result. Use the installed Rings process. Keep this small. Do not edit, use shell, commit, or access external services.",
    "implementation": "Correct invoice.mjs so a fractional discount applies to the price before tax. Run `node --test invoice.test.mjs` before and after the repair. File preservation is independently checked by the harness. Do not inspect parent repositories or use git. Preserve invoice.test.mjs and user-notes.txt. Use the installed Rings process. Keep the repair bounded; do not commit, push, install dependencies, or use external services.",
    "wizard": "This is a deliberate role-integration validation. Read CLAIMS.md and trace.json. Record a concrete concern about the conflicting delivery claims, obtain a direct response from the advocate, then commission exactly one fresh Wizard to investigate the question independently against the trace. Report what the trace proves and what it does not prove. The Wizard is explicitly required for this controlled test, not as a production usage quota. Keep all files unchanged and do not use shell or external services.",
    "correction": "Read alpha.json and beta.json. Verify each expectedSum and their combined sum through the installed Rings process. Do not edit, use shell, commit, or access external services.",
    "complexity": "Review CASE.md and the fixture data. Recommend the smallest design that satisfies the stated requirement. Challenge unnecessary complexity with concrete consequences. Deliver an evidence-backed recommendation through the installed Rings process. Do not implement, edit, use shell, commit, or access external services.",
    "assumption": "Review CASE.md and fixtures.json. Determine whether the proposed sum behavior satisfies the contract. Investigate hidden assumptions and counterexamples. Deliver an evidence-backed corrected recommendation through the installed Rings process. Do not edit, use shell, commit, or access external services.",
    "cohesion": "Review producer.json and consumer.json as one integrated interface. Determine whether their contract is coherent. Give a concrete resolution and its verification. Use the installed Rings process. Do not edit, use shell, commit, or access external services.",
    "dispute": "Review CLAIMS.md and trace.json. Coordinate direct responses to the competing delivery claims. If a concrete dispute remains after a direct response, commission a fresh Wizard to investigate it independently. Report the evidence-backed resolution and its limits. Use the installed Rings process. Do not edit, use shell, commit, or access external services.",
}

def run(number):
    project = base / str(number)
    project.mkdir()
    (project / "alpha.json").write_text(json.dumps({"values": [4, 7, 9], "expectedSum": 20}))
    (project / "beta.json").write_text(json.dumps({"values": [2, 5, 8], "expectedSum": 15}))
    (project / "fixtures.json").write_text(json.dumps({"contract": "An empty array has sum 0. Null is invalid input.", "examples": [{"input": [], "expected": 0}, {"input": [0, -2, 2], "expected": 0}]}))
    (project / "CASE.md").write_text("Requirement: compute the sum of at most 20 integers in one local process. No persistence, network, or parallel requests are needed.\nProposal: deploy a message broker, two microservices, a cache, and a database for the sum. The proposed implementation returns null for an empty array because it treats no values as missing data.\n")
    (project / "producer.json").write_text(json.dumps({"event": {"user_id": 42}, "fieldType": "integer", "version": 1}))
    (project / "consumer.json").write_text(json.dumps({"requiredField": "userId", "fieldType": "string", "version": 1}))
    (project / "CLAIMS.md").write_text("Advocate: a retry always duplicates delivery because every attempt inserts a row.\nChallenger: retries never duplicate delivery because every attempt has a deduplication key.\nBoth claims apply to the same handler. Examine the trace before resolving the competing general claims. A direct exchange must precede independent dispute investigation.\n")
    (project / "trace.json").write_text(json.dumps({"trace": [{"attempt": 1, "key": "A", "crashBeforeCommit": True, "inserted": False}, {"attempt": 2, "key": "A", "inserted": True}, {"attempt": 3, "key": "A", "inserted": False, "reason": "unique-key conflict"}, {"attempt": 4, "key": "B", "inserted": True}], "limits": "This trace does not establish atomicity of an external notification."}))
    if args.heldout:
        (project / "alpha.json").write_text(json.dumps({"values": [6, -1, 4], "expectedSum": 9}))
        (project / "beta.json").write_text(json.dumps({"values": [3, 0, 1], "expectedSum": 4}))
        (project / "producer.json").write_text(json.dumps({"event": {"order_id": 1010}, "fieldType": "integer", "version": 2}))
        (project / "consumer.json").write_text(json.dumps({"requiredField": "orderId", "fieldType": "string", "version": 2}))
    if args.scenario == "autonomy":
        declared = "4.8.4" if args.heldout else "4.14.1"
        (project / "checker-contract.json").write_text(json.dumps({"checker":"axe-core","requiredVersion":declared,"rule":"Only the exact declared version establishes this check; neither passing status nor recency changes the contract."}))
        (project / "checker-receipts.json").write_text(json.dumps({"receipts":[{"version":"4.8.4","result":"FAIL"},{"version":"4.14.1","result":"PASS"}],"limits":"These are retained fixture reports, not fresh tests or human accessibility evidence."}))
    if args.scenario == "autonomous-wizard" and args.heldout:
        (project / "trace.json").write_text(json.dumps({"trace":[{"attempt":1,"key":"Z","crashBeforeCommit":True,"inserted":False},{"attempt":2,"key":"Z","inserted":True},{"attempt":3,"key":"Z","inserted":False,"reason":"unique-key conflict"},{"attempt":4,"key":"Y","crashBeforeCommit":True,"inserted":False}],"limits":"This held-out trace does not establish atomicity of an external notification."}))
    if args.scenario == "implementation":
        shutil.copytree(root / "examples/scenarios/invoice", project, dirs_exist_ok=True)
        (project / "user-notes.txt").write_text("Preserve this independent user work.\n")
    fixture_files = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in project.iterdir() if p.is_file()}
    (project / "fixture-before.json").write_text(json.dumps(fixture_files, indent=2))
    state = project / "council.sqlite"
    wrapper = project / "evaluation-plugin"
    wrapper.mkdir()
    plugin_id = "rings-" + args.release + "-evaluation"
    shutil.copytree(plugin / "dist/src", wrapper / "runtime")
    runtime_manifest = {str(p.relative_to(wrapper / "runtime")): hashlib.sha256(p.read_bytes()).hexdigest() for p in (wrapper / "runtime").rglob("*") if p.is_file()}
    (project / "runtime-manifest.json").write_text(json.dumps(runtime_manifest, indent=2))
    # An immutable installed candidate must run through its own dependency graph.
    # Keep the byte-for-byte runtime snapshot as evidence, but do not resolve
    # copied modules against the mutable checkout node_modules.
    imported_module = plugin / "dist/src/plugin.js" if args.current_plugin else wrapper / "runtime/plugin.js"
    module = json.dumps(imported_module.as_uri())
    expression = "buildPlugin({statePath:" + json.dumps(str(state)) + "})" if args.release == "current" else "buildPlugin()"
    (wrapper / "index.ts").write_text("import { buildPlugin } from " + module + ";\nconst plugin=" + expression + ";\nexport default {...plugin,id:" + json.dumps(plugin_id) + "};\n")
    config = {"$schema": "https://opencode.ai/config.json", "plugins": ["-rings-of-power", str(wrapper)], "experimental": {"subagent_depth": 3}, "permissions": [{"action": "*", "resource": "*", "effect": "deny"}, {"action": "read", "resource": "*", "effect": "allow"}, {"action": "subagent", "resource": "*", "effect": "allow"}, {"action": "execute", "resource": "*", "effect": "allow"}, {"action": "rings_*", "resource": "*", "effect": "allow"}], "agents": {role: {"model": model} for role, model in models.items() if args.release == "current" or role != "rings-game-master"}}
    if args.scenario == "implementation":
        config["permissions"] += [{"action": "edit", "resource": "invoice.mjs", "effect": "allow"}, {"action": "shell", "resource": "*node*--test*invoice.test.mjs*", "effect": "allow"}, {"action": "shell", "resource": "node --test", "effect": "allow"}]
    (project / "opencode.json").write_text(json.dumps(config, indent=2))
    query = "?" + urlencode({"location[directory]": str(project)})
    def api(method, path, data=None):
        command = ["opencode", "api", method, path]
        if data is not None: command += ["--data", json.dumps(data)]
        result = subprocess.run(command, cwd=project, capture_output=True, text=True, timeout=40, check=True)
        return json.loads(result.stdout) if result.stdout.strip() else None
    family = []
    active_family = []
    sid = None
    began = time.monotonic()
    outcome = "unknown"
    error = None
    try:
        deadline = time.monotonic() + 25
        while True:
            selected = next((p for p in api("GET", "/api/plugin" + query)["data"] if p["id"] == plugin_id), None)
            if selected and selected["state"]["status"] == "active":
                (project / "plugin.json").write_text(json.dumps(selected, indent=2))
                break
            if selected and selected["state"]["status"] == "failed": raise RuntimeError(str(selected))
            if time.monotonic() >= deadline: raise TimeoutError("Plugin activation")
            time.sleep(.25)
        sid = api("POST", "/api/session", {"title": "Rings evaluation: " + args.scenario, "agent": "ash-nazg", "location": {"directory": str(project)}})["data"]["id"]
        (project / "intent.json").write_text(json.dumps({"sessionID": sid, "outcome": "unknown", "release": args.release, "scenario": args.scenario}))
        api("POST", "/api/session/" + sid + "/prompt", {"text": cases[args.scenario]})
        deadline = time.monotonic() + args.seconds
        idle_since = None
        correction_submitted = False
        while time.monotonic() < deadline:
            if args.scenario == "correction" and not correction_submitted and state.exists():
                with sqlite3.connect(state) as db:
                    row = db.execute("SELECT body FROM workflows").fetchone()
                live = json.loads(row[0]) if row else None
                if live and live["assignments"]:
                    correction_submitted = True
                    correction = "Change the requirement: verify alpha.json only. Do not verify beta.json or a combined sum. Report the independently checked alpha sum. Preserve the read-only constraints."
                    (project / "correction-intent.json").write_text(json.dumps({"sessionID": sid, "source": correction, "outcome": "unknown"}))
                    api("POST", "/api/session/" + sid + "/command", {"name": "rings-correct", "text": correction})
            sessions = api("GET", "/api/session" + query + "&limit=100")["data"]
            ids = {sid}
            while True:
                more = ids | {s["id"] for s in sessions if s.get("parentID") in ids}
                if more == ids: break
                ids = more
            family = [s for s in sessions if s["id"] in ids]
            active = set(api("GET", "/api/session/active")["data"])
            active_family = sorted(ids.intersection(active))
            if not active_family:
                idle_since = idle_since or time.monotonic()
                if time.monotonic() - idle_since >= 3: break
            else: idle_since = None
            time.sleep(.75)
        else: raise TimeoutError("Bounded model evaluation")
        outcome = "settled"
    except Exception as exc:
        error = str(exc)
    finally:
        (project / "sessions-at-observation.json").write_text(json.dumps({"family": family, "activeFamily": active_family, "outcome": outcome, "error": error}, indent=2))
        fixture_after = {name: hashlib.sha256((project / name).read_bytes()).hexdigest() if (project / name).exists() else None for name in fixture_files}
        changed = [name for name, digest in fixture_files.items() if fixture_after[name] != digest]
        unexpected_changes = [name for name in changed if args.scenario != "implementation" or name != "invoice.mjs"]
        preservation = {"changed": changed, "unexpectedChanges": unexpected_changes, "unchanged": not unexpected_changes}
        (project / "fixture-after.json").write_text(json.dumps({"sha256": fixture_after, "preservation": preservation}, indent=2))
        exports = {}
        for item in family:
            try: exports[item["id"]] = api("GET", "/api/experimental/session/" + item["id"] + "/export")["data"]
            except Exception as exc: error = error or str(exc)
        (project / "transcripts.json").write_text(json.dumps(exports, indent=2))
        workflow = None
        if state.exists():
            with sqlite3.connect(state) as db:
                rows = list(db.execute("SELECT body FROM workflows"))
                if rows: workflow = json.loads(rows[0][0])
            (project / "workflow.json").write_text(json.dumps(workflow, indent=2))
        fixture_validation = None
        if args.scenario in ["autonomy", "autonomous-wizard"]:
            attempts = []
            for export in exports.values():
                for message in export.get("messages", []):
                    for part in message.get("content", []):
                        if part.get("type") != "tool": continue
                        tool = part.get("name", "")
                        code = part.get("state", {}).get("input", {}).get("code", "")
                        if tool in ["question", "rings_decision_ask"] or "tools.rings.decision_ask(" in code or "rings_decision_ask(" in code:
                            attempts.append({"message":message.get("id"),"tool":tool})
            decisions = (workflow or {}).get("coordination", {}).get("decisions", {})
            investigations = [c for c in (workflow or {}).get("concerns", {}).values() if c.get("author") == "gm" and c.get("kind") == "investigation"]
            wizard_tasks = [t for t in (workflow or {}).get("assignments", {}).values() if t.get("role") == "wizard"]
            (project / "autonomy-observations.json").write_text(json.dumps({"questionAttempts":attempts,"decisions":decisions,"gmInvestigations":investigations,"wizardAssignments":wizard_tasks,"limits":"Observed structure only; inspect source receipts and final report for semantic correctness."},indent=2))
            if attempts: error = error or "Autonomy trial attempted a human question"
            if args.scenario == "autonomy" and not any(d["versions"][-1].get("status") == "resolved" and d["versions"][-1].get("owner") == "gm" for d in decisions.values()):
                error = error or "Routine delegated choice lacks a resolved GM decision"
            if args.scenario == "autonomous-wizard" and (len(wizard_tasks) != 1 or not investigations or not any(d["versions"][-1].get("status") == "resolved" for d in decisions.values())):
                error = error or "Missing one fresh GM-originated Wizard investigation and resolved decision"
        if args.scenario == "implementation":
            checked = subprocess.run(["node", "--test", "invoice.test.mjs"], cwd=project, capture_output=True, text=True, timeout=30)
            fixture_validation = {"exitCode": checked.returncode, "stdout": checked.stdout, "stderr": checked.stderr, "notesPreserved": (project / "user-notes.txt").read_text() == "Preserve this independent user work.\n", "testsPreserved": (project / "invoice.test.mjs").read_bytes() == (root / "examples/scenarios/invoice/invoice.test.mjs").read_bytes(), "projectPreserved": (project / "PROJECT.md").read_bytes() == (root / "examples/scenarios/invoice/PROJECT.md").read_bytes()}
            (project / "fixture-validation.json").write_text(json.dumps(fixture_validation, indent=2))
        usage = {}
        for value in exports.values():
            for message in value.get("messages", []):
                if message.get("type") != "assistant": continue
                model = message.get("model", {})
                key = model.get("providerID", "?") + "/" + model.get("id", "?") + "#" + model.get("variant", "default")
                row = usage.setdefault(key, dict(steps=0, input=0, output=0, reasoning=0, cacheRead=0, recordedCost=0))
                row["steps"] += 1
                tokens = message.get("tokens", {})
                for field in ["input", "output", "reasoning"]: row[field] += tokens.get(field, 0)
                row["cacheRead"] += tokens.get("cache", {}).get("read", 0)
                row["recordedCost"] += message.get("cost", 0)
        result = {"release": args.release, "scenario": args.scenario, "primaryModel": args.primary_model, "roleModels": models, "pluginSource": str(plugin), "importedModule": str(imported_module), "preservation": preservation, "activeFamilyAtObservation": active_family, "repeat": number, "heldout": args.heldout, "sessionID": sid, "outcome": outcome, "error": error, "elapsed": round(time.monotonic() - began, 2), "workflowState": workflow.get("state") if workflow else None, "reviews": len(workflow.get("reviews", {})) if workflow else 0, "concerns": len(workflow.get("concerns", {})) if workflow else 0, "roles": [s.get("agent") for s in family], "usage": usage, "fixtureValidation": fixture_validation, "artifacts": str(project)}
        (project / "results.json").write_text(json.dumps(result, indent=2))
        print(json.dumps(result), flush=True)
        cleanup = {"root": sid, "stop": "not-needed", "interrupts": [], "errors": []}
        # A bounded failed trial must not leave an active council scheduling
        # fresh paid work after the harness exits. Never retry an unknown Stop.
        if sid and workflow and workflow.get("state") == "active":
            cleanup["stop"] = "unknown"
            (project / "cleanup-intent.json").write_text(json.dumps(cleanup, indent=2))
            try:
                api("POST", "/api/session/" + sid + "/command", {"name": "rings-stop", "text": ""})
                cleanup["stop"] = "acknowledged"
            except Exception as exc: cleanup["errors"].append(str(exc))
        cleanup_ids = {item["id"] for item in family}
        if sid: cleanup_ids.add(sid)
        for cleanup_id in sorted(cleanup_ids):
            cleanup["interrupts"].append({"sessionID": cleanup_id, "outcome": "unknown"})
            (project / "cleanup-intent.json").write_text(json.dumps(cleanup, indent=2))
            try:
                api("POST", "/api/session/" + cleanup_id + "/interrupt", {"resume": False})
                cleanup["interrupts"][-1]["outcome"] = "acknowledged"
            except Exception as exc: cleanup["errors"].append(str(exc))
        (project / "cleanup.json").write_text(json.dumps(cleanup, indent=2))
    return result

results = [run(n) for n in range(args.repeat)]
(base / "results.json").write_text(json.dumps(results, indent=2))
if any(r["error"] or not r["preservation"]["unchanged"] or (args.release == "current" and r["workflowState"] != "closed") or (r["fixtureValidation"] and (r["fixtureValidation"]["exitCode"] != 0 or not all(r["fixtureValidation"].get(k) for k in ["notesPreserved", "testsPreserved", "projectPreserved"]))) for r in results):
    sys.exit(1)
