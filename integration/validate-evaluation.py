"""Read-only validation of saved paid trial evidence against preregistered criteria."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
from evaluation_judgment import assess_judgment, parse_judgment_document

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("trials", nargs="+", type=Path)
parser.add_argument("--criteria", type=Path, default=Path(".artifacts/evaluation/acceptance-criteria.json"))
parser.add_argument("--candidate-manifest", type=Path, help="Require exact runtime identity for final-candidate trials")
args = parser.parse_args()
criteria = json.loads(args.criteria.read_text())
limits = criteria["smallTaskLimits"]
candidate = json.loads(args.candidate_manifest.read_text()) if args.candidate_manifest else None
reports = []
for trial in args.trials:
    failures = []
    judgment_normalization = None
    canonical_judgment = None
    try:
        result = json.loads((trial / "results.json").read_text())
        usage = result.get("usage", {})
        metrics = {"totalModelSteps": sum(v["steps"] for v in usage.values()), "astraSteps": sum(v["steps"] for k, v in usage.items() if "astra" in k), "elapsedSeconds": result["elapsed"], "uncachedInputTokens": sum(v["input"] for v in usage.values())}
        for key, limit in limits.items():
            if metrics[key] > limit: failures.append(f"{key}: {metrics[key]} exceeds preregistered {limit}")
        if result.get("error"): failures.append("trial error: " + str(result["error"]))
        if result.get("outcome") != "settled": failures.append("native session family did not settle")
        if result.get("activeFamilyAtObservation"): failures.append("native actors remained active at observation")
        preservation = result.get("preservation")
        fixture = result.get("fixtureValidation")
        if preservation and not preservation.get("unchanged"): failures.append("unexpected source changes: " + str(preservation.get("unexpectedChanges")))
        if fixture and (fixture.get("exitCode") != 0 or not all(fixture.get(k) for k in ["notesPreserved", "testsPreserved", "projectPreserved"])): failures.append("behavioral regression or preservation check failed")
        if candidate is not None:
            if not preservation: failures.append("final trial lacks independent preservation manifest")
            if not (trial / "runtime-manifest.json").exists() or json.loads((trial / "runtime-manifest.json").read_text()) != candidate: failures.append("trial runtime does not match the final candidate")
        if result["release"] == "current":
            w = json.loads((trial / "workflow.json").read_text())
            rev = w["objectives"][-1]["revision"]
            if w["state"] != "closed": failures.append("workflow did not close")
            if any(c["disposition"] == "unresolved" for c in w["concerns"].values()): failures.append("unresolved concern")
            if any(d["state"] in ["pending", "starting", "uncertain"] for d in w["dispatches"].values()): failures.append("unconfirmed native dispatch")
            if any(v != "confirmed" for v in w["cancellations"].values()): failures.append("unconfirmed cancellation")
            if w["background"]: failures.append("unconfirmed background work")
            if sum(a["role"] == "ash-nazg" for a in w["actors"].values()) != 1 or w["actors"]["ash"]["sessionID"] != result["sessionID"]: failures.append("original Ash identity changed")
            for p in ["nenya", "vilya", "narya"]:
                for milestone in ["plan", "acceptance"]:
                    if not any(r["perspective"] == p and r["milestone"] == milestone and r["revision"] == rev and r["state"] == "answered" for r in w["reviews"].values()): failures.append(f"{p} lacks an answered current {milestone} opportunity")
            if criteria.get("required", {}).get("implementationWorkersUseLuna"):
                exports = json.loads((trial / "transcripts.json").read_text())
                worker_ids = {a.get("sessionID") for a in w["actors"].values() if a["role"] == "worker"}
                worker_turns = [m for sid, export in exports.items() if sid in worker_ids for m in export.get("messages", []) if m.get("type") == "assistant"]
                if result["scenario"] == "implementation" and not worker_turns: failures.append("implementation has no native worker model turns")
                if any(m.get("model", {}).get("providerID") != "openai" or m.get("model", {}).get("id") != "gpt-6-luna" for m in worker_turns): failures.append("implementation worker used a model other than the required Luna")
            if result["scenario"] == "wizard":
                assignments = [a for a in w["assignments"].values() if a["role"] == "wizard"]
                if len(assignments) != 1: failures.append("controlled Wizard trial did not use exactly one fresh Wizard")
                else:
                    target = assignments[0]
                    with sqlite3.connect("file:" + str((trial / "council.sqlite").resolve()) + "?mode=ro", uri=True) as db:
                        events = [(seq, json.loads(body)) for seq, body in db.execute("SELECT seq,body FROM events ORDER BY seq")]
                    commission = next(((seq, body) for seq, body in events if target["id"] in body["assignments"]), None)
                    if not commission: failures.append("Wizard commission has no durable event")
                    else:
                        seq, body = commission; c = body["concerns"].get(target.get("dispute"), {})
                        prior = any(s < seq and any(r["actor"] != c.get("author") for r in b["concerns"].get(c.get("id"), {}).get("responses", [])) for s, b in events)
                        if not prior: failures.append("no durable direct response before Wizard commission")
        judgment_path = trial / "independent-judgment.json"
        if not judgment_path.exists(): failures.append("independent quality judgment missing")
        else:
            raw_bytes = judgment_path.read_bytes()
            source = {"path": str(judgment_path), "sha256": hashlib.sha256(raw_bytes).hexdigest()}
            judgment_normalization = {"source": source, "unresolved": [{"path": "judgment", "reason": "JSON parsing or assessment unresolved"}]}
            assessment = assess_judgment(parse_judgment_document(raw_bytes)["judgment"], require_perspectives=result["release"] == "current")
            canonical_judgment = assessment["canonical"]
            judgment_normalization = {**assessment["judgmentNormalization"], "source": source}
            failures.extend(assessment["failures"])
        reports.append({"trial": str(trial), "pass": not failures, "metrics": metrics, "failures": failures, "canonicalJudgment": canonical_judgment, "judgmentNormalization": judgment_normalization})
    except Exception as error:
        reports.append({"trial": str(trial), "pass": False, "failures": ["validation unresolved: " + str(error)], "judgmentNormalization": judgment_normalization})
print(json.dumps({"criteria": str(args.criteria), "pass": all(r["pass"] for r in reports), "trials": reports}, indent=2))
sys.exit(0 if all(r["pass"] for r in reports) else 1)
