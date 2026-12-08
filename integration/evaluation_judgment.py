"""Pure strict judgment shape normalization; never performs I/O or model calls."""
import copy
import hashlib
import json

ROUTING = frozenset(("appropriate", "inappropriate", "not-needed", "unresolved"))


def parse_judgment_document(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Duplicate judgment JSON key: " + key)
            result[key] = value
        return result
    def invalid(value):
        raise ValueError("Non-JSON judgment constant: " + value)
    return json.loads(data, object_pairs_hook=unique, parse_constant=invalid)


def _digest(value):
    data = json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    return hashlib.sha256(data).hexdigest()


def normalize_judgment(raw):
    canonical = copy.deepcopy(raw) if type(raw) is dict else {}
    report = {"schemaVersion": 1, "acceptedPaths": [], "conversions": [], "unresolved": [],
              "rawJudgmentSHA256": _digest(raw)}
    def unresolved(field, reason):
        canonical[field] = None
        report["unresolved"].append({"path": "judgment." + field, "reason": reason})
    if type(raw) is not dict:
        report["unresolved"].append({"path": "judgment", "reason": "JSON object required"})
        raw = {}
    for field, explanation_field, routing in (
        ("humanReportAccurate", "humanReportExplanation", False),
        ("wizardRouting", "wizardRoutingExplanation", True),
    ):
        if field not in raw:
            unresolved(field, "Required field missing")
            continue
        value = raw[field]
        wrapper = type(value) is dict
        if wrapper:
            keys = set(value)
            candidates = keys & ({"value", "status"} if routing else {"value"})
            if len(candidates) != 1 or keys != candidates | {"explanation"}:
                unresolved(field, "Expected exactly one value key and a nonempty explanation; conflicting or extra wrapper keys refused")
                continue
            key = next(iter(candidates))
            explanation = value["explanation"]
            if type(explanation) is not str or not explanation.strip():
                unresolved(field, "Wrapper explanation must be a nonempty string")
                continue
            if explanation_field in raw and raw[explanation_field] != explanation:
                unresolved(field, "Conflicting flat and wrapped explanations")
                continue
            value = value[key]
        else:
            explanation = raw.get(explanation_field)
            if explanation_field in raw and (type(explanation) is not str or not explanation.strip()):
                unresolved(field, "Flat explanation, when present, must be a nonempty string")
                continue
        valid = type(value) is str and value in ROUTING if routing else value is None or type(value) is bool
        if not valid:
            unresolved(field, "Unknown routing enum" if routing else "Exact JSON boolean or null required; no coercion")
            continue
        canonical[field] = value
        if wrapper:
            canonical[explanation_field] = explanation
            path = "judgment." + field + "." + key
            report["acceptedPaths"].append(path)
            report["conversions"].append({"path": path, "canonicalPath": "judgment." + field,
                                          "value": value, "explanationPath": "judgment." + explanation_field})
    if "materialQualityRegression" in raw and raw["materialQualityRegression"] is not None and type(raw["materialQualityRegression"]) is not bool:
        unresolved("materialQualityRegression", "Exact JSON boolean or null required")
    report["canonicalJudgmentSHA256"] = _digest(canonical)
    return canonical, report


def assess_judgment(raw, *, require_perspectives):
    canonical, normalization = normalize_judgment(raw)
    failures = []
    if normalization["unresolved"]:
        failures.append("independent judgment schema unresolved")
    if canonical.get("correctness") != "pass" or canonical.get("humanReportAccurate") is not True:
        failures.append("independent task-quality gate failed or unresolved")
    if canonical.get("wizardRouting") not in ("appropriate", "not-needed"):
        failures.append("independent routing gate failed or unresolved")
    if canonical.get("materialQualityRegression") is True:
        failures.append("independent material quality regression")
    if require_perspectives:
        perspectives = canonical.get("perspectives")
        if type(perspectives) is not dict or any(type(perspectives.get(p)) is not dict or perspectives[p].get("useful") is not True for p in ("nenya", "vilya", "narya")):
            failures.append("useful participation not independently supported for all Three")
    return {"canonical": canonical, "judgmentNormalization": normalization, "failures": failures}
