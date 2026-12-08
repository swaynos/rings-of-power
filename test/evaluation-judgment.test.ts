import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const python = String.raw`
import ast, copy, hashlib, importlib.util, json, pathlib, subprocess, sys, tempfile, unittest
from unittest import mock
root = pathlib.Path.cwd()
path = root / "integration/evaluation_judgment.py"
with mock.patch.object(pathlib.Path, "mkdir", side_effect=AssertionError("write during import")), mock.patch.object(pathlib.Path, "write_text", side_effect=AssertionError("write during import")), mock.patch.object(subprocess, "run", side_effect=AssertionError("process during import")):
    spec = importlib.util.spec_from_file_location("evaluation_judgment_test", path)
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)

def good():
    return {"correctness": "pass", "humanReportAccurate": True, "humanReportExplanation": "report evidence", "wizardRouting": "not-needed", "wizardRoutingExplanation": "route evidence", "materialQualityRegression": None, "perspectives": {p: {"useful": True, "explanation": "observed", "citations": ["synthetic-message"]} for p in ("nenya", "vilya", "narya")}}

def assess(raw):
    return helper.assess_judgment(raw, require_perspectives=True)

class JudgmentSchema(unittest.TestCase):
    def test_flat_and_wrapped_true_have_identical_canonical_values_and_preserved_explanations(self):
        flat = good(); nested = good()
        nested["humanReportAccurate"] = {"value": True, "explanation": "report evidence"}
        nested["wizardRouting"] = {"status": "not-needed", "explanation": "route evidence"}
        original = copy.deepcopy(nested)
        self.assertEqual(assess(flat)["canonical"], assess(nested)["canonical"])
        self.assertEqual(assess(nested)["failures"], [])
        self.assertEqual(nested, original)
        self.assertEqual(assess(nested)["judgmentNormalization"]["acceptedPaths"], ["judgment.humanReportAccurate.value", "judgment.wizardRouting.status"])

    def test_false_and_wrapped_false_never_become_approval(self):
        for value in (False, {"value": False, "explanation": "report evidence"}):
            raw = good(); raw["humanReportAccurate"] = value
            result = assess(raw)
            self.assertIs(result["canonical"]["humanReportAccurate"], False)
            self.assertIn("independent task-quality gate failed or unresolved", result["failures"])

    def test_human_unknown_missing_conflicts_and_coercions_fail(self):
        invalid = [1, 0, "true", "false", [], {}, {"explanation": "yes"}, {"value": True}, {"value": True, "explanation": " "}, {"value": True, "explanation": 1}, {"value": True, "status": False, "explanation": "report evidence"}, {"value": True, "explanation": "report evidence", "confidence": 1}]
        for value in invalid:
            with self.subTest(value=value):
                raw = good(); raw["humanReportAccurate"] = value
                result = assess(raw)
                self.assertIsNone(result["canonical"]["humanReportAccurate"])
                self.assertTrue(result["failures"])
                self.assertTrue(result["judgmentNormalization"]["unresolved"])
        for value in (None, {"value": None, "explanation": "report evidence"}):
            raw = good(); raw["humanReportAccurate"] = value
            self.assertTrue(assess(raw)["failures"])
        raw = good(); del raw["humanReportAccurate"]
        self.assertTrue(assess(raw)["failures"])
        raw = good(); raw["humanReportAccurate"] = {"value": True, "explanation": "conflicting"}
        self.assertTrue(assess(raw)["failures"])

    def test_all_routing_enum_shapes_preserve_positive_and_negative_meaning(self):
        for value in ("appropriate", "inappropriate", "not-needed", "unresolved"):
            for form in (value, {"value": value, "explanation": "route evidence"}, {"status": value, "explanation": "route evidence"}):
                raw = good(); raw["wizardRouting"] = form
                result = assess(raw)
                self.assertEqual(result["canonical"]["wizardRouting"], value)
                self.assertEqual(not result["failures"], value in ("appropriate", "not-needed"))

    def test_missing_unknown_and_ambiguous_routing_always_fail(self):
        invalid = [None, True, 1, "unknown", "not needed", {}, {"value": "not-needed"}, {"status": "appropriate", "explanation": " "}, {"value": "appropriate", "status": "inappropriate", "explanation": "route evidence"}, {"value": "appropriate", "status": "appropriate", "explanation": "route evidence"}, {"status": "not-needed", "explanation": "route evidence", "approved": True}]
        for value in invalid:
            raw = good(); raw["wizardRouting"] = value
            self.assertIsNone(assess(raw)["canonical"]["wizardRouting"])
            self.assertTrue(assess(raw)["failures"])
        raw = good(); del raw["wizardRouting"]
        self.assertIn("independent routing gate failed or unresolved", assess(raw)["failures"])

    def test_other_semantic_flags_stay_strict_without_new_baseline_quorum(self):
        for value in (False, None, 1, "true", {"value": True}):
            raw = good(); raw["perspectives"]["nenya"]["useful"] = value
            self.assertIn("useful participation not independently supported for all Three", assess(raw)["failures"])
        for value in (None, False):
            raw = good(); raw["materialQualityRegression"] = value
            self.assertEqual(assess(raw)["failures"], [])
        raw = good(); del raw["materialQualityRegression"]
        self.assertEqual(assess(raw)["failures"], [])
        raw = good(); raw["materialQualityRegression"] = True
        self.assertIn("independent material quality regression", assess(raw)["failures"])
        for value in (1, "false", {"value": False}):
            raw = good(); raw["materialQualityRegression"] = value
            self.assertTrue(assess(raw)["failures"])
        for value in ("fail", "unresolved", None, {"value": "pass"}):
            raw = good(); raw["correctness"] = value
            self.assertTrue(assess(raw)["failures"])
        raw = good(); raw["perspectives"] = None
        self.assertTrue(assess(raw)["failures"])
        self.assertEqual(helper.assess_judgment(raw, require_perspectives=False)["failures"], [])

    def test_duplicate_keys_and_nonjson_constants_reject_without_last_value_wins(self):
        for text in ('{"humanReportAccurate":false,"humanReportAccurate":true}', '{"value":false,"value":true}', '{"value":NaN}', '{"value":Infinity}'):
            with self.assertRaises(ValueError): helper.parse_judgment_document(text)
        for raw in (None, [], "true"):
            self.assertTrue(assess(raw)["failures"])

    def test_both_entrypoints_use_same_pure_assessment_and_explicit_flat_prompt(self):
        for name in ("judge-evaluation.py", "validate-evaluation.py"):
            text = (root / "integration" / name).read_text()
            tree = ast.parse(text)
            self.assertTrue(any(isinstance(n, ast.ImportFrom) and n.module == "evaluation_judgment" and any(a.name == "assess_judgment" for a in n.names) for n in tree.body))
            self.assertTrue(any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "assess_judgment" for n in ast.walk(tree)))
        text = (root / "integration/judge-evaluation.py").read_text()
        self.assertIn('"humanReportExplanation"', text)
        self.assertIn('"wizardRoutingExplanation"', text)
        self.assertIn("Do NOT wrap wizardRouting or humanReportAccurate in objects", text)
        self.assertNotIn("humanReportAccurate: true/false/null, with explanation", text)

    def test_shared_judge_check_and_readonly_validator_cli_have_semantic_parity(self):
        # Extract only the existing-judgment check function, never execute judge
        # top-level setup, config writes, native API calls, or model generation.
        tree = ast.parse((root / "integration/judge-evaluation.py").read_text())
        function = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "check")
        namespace = {"json": json, "assess_judgment": helper.assess_judgment, "failures": []}
        exec(compile(ast.Module(body=[function], type_ignores=[]), "judge-check-only", "exec"), namespace)
        variants = []
        for human in (True, False, None, 1, "true", {"value": True, "explanation": "report evidence"}, {"value": False, "explanation": "report evidence"}):
            raw = good(); raw["humanReportAccurate"] = human; variants.append(raw)
        for route in ({"status": "not-needed", "explanation": "route evidence"}, {"value": "inappropriate", "explanation": "route evidence"}, {"value": "appropriate", "status": "unresolved", "explanation": "route evidence"}, None):
            raw = good(); raw["wizardRouting"] = route; variants.append(raw)
        raw = good(); del raw["wizardRouting"]; variants.append(raw)
        raw = good(); raw["materialQualityRegression"] = True; variants.append(raw)
        with tempfile.TemporaryDirectory(prefix="synthetic-judgment-") as folder:
            trial = pathlib.Path(folder)
            (trial / "results.json").write_text(json.dumps({"release": "current", "scenario": "straightforward", "sessionID": "synthetic-root", "elapsed": 1, "usage": {}, "outcome": "settled", "error": None, "activeFamilyAtObservation": [], "preservation": {"unchanged": True}}))
            (trial / "workflow.json").write_text(json.dumps({"state": "closed", "objectives": [{"revision": 1}], "concerns": {}, "dispatches": {}, "cancellations": {}, "background": {}, "actors": {"ash": {"role": "ash-nazg", "sessionID": "synthetic-root"}}, "reviews": {p+m: {"perspective": p, "milestone": m, "revision": 1, "state": "answered"} for p in ("nenya", "vilya", "narya") for m in ("plan", "acceptance")}}))
            criteria = trial / "criteria.json"; criteria.write_text(json.dumps({"smallTaskLimits": {"totalModelSteps": 70, "astraSteps": 10, "elapsedSeconds": 600, "uncachedInputTokens": 300000}, "required": {}}))
            for raw in variants:
                payload = json.dumps({"judgment": raw}, indent=1).encode()
                path = trial / "independent-judgment.json"; path.write_bytes(payload)
                namespace["failures"].clear()
                expected = namespace["check"](trial, raw)
                run = subprocess.run([sys.executable, "-B", str(root / "integration/validate-evaluation.py"), str(trial), "--criteria", str(criteria)], capture_output=True, text=True, timeout=10)
                report = json.loads(run.stdout)
                self.assertEqual(report["pass"], not expected["failures"])
                self.assertEqual(run.returncode, 0 if report["pass"] else 1)
                self.assertEqual(bool(namespace["failures"]), bool(expected["failures"]))
                self.assertEqual(report["trials"][0]["canonicalJudgment"], expected["canonical"])
                self.assertEqual(report["trials"][0]["judgmentNormalization"]["source"]["sha256"], hashlib.sha256(payload).hexdigest())
                self.assertEqual(path.read_bytes(), payload, "raw judge bytes must never change")

result = unittest.TextTestRunner(stream=sys.stdout, verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(JudgmentSchema))
print("JUDGMENT_SCHEMA_RESULT " + json.dumps({"testsRun": result.testsRun, "failures": len(result.failures), "errors": len(result.errors)}))
sys.exit(0 if result.wasSuccessful() else 1)
`;

test("strict judgment normalization preserves semantics, raw bytes, and judge/validator parity", { timeout: 30000 }, async () => {
  const { stdout } = await promisify(execFile)("python3", ["-B", "-c", python], { cwd: process.cwd(), timeout: 25000, maxBuffer: 1024 * 1024 });
  const line = stdout.split("\n").find(line => line.startsWith("JUDGMENT_SCHEMA_RESULT "));
  assert.ok(line, stdout);
  const result = JSON.parse(line.slice("JUDGMENT_SCHEMA_RESULT ".length));
  assert.deepEqual(result, { testsRun: 9, failures: 0, errors: 0 });
  console.log(stdout);
});
