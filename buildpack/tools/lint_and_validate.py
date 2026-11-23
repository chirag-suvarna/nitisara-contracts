"""Schema validation and content lint for the whole pack. Exit code 1 on any failure.

Checks
  S1  every rule pack file validates against its JSON Schema
  S2  golden facts validate against derived_facts; sample answers against intake_answers
  S3  every eval case validates against eval_case
  S4  every CEL trigger and addendum compiles
  L1  no em dash (U+2014) anywhere in docs, rule pack, fixtures or eval
  L2  every {{placeholder}} in risk wording is a defined value; every SLA placeholder is registered
  L3  every risk has wording for each side its trigger can fire for
  L4  conduct slots and risks point at each other consistently
  L5  the IDs in the v3 ranking table, the risk files and the v2 entries are the same set
  L6  Indian rupee formatting cases
  L7  OpenAPI document is valid 3.1
"""
import json
import re
import sys
from pathlib import Path

import celpy
import jsonschema
import yaml
from openapi_spec_validator import validate as validate_openapi

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_fixtures  # noqa: E402
import engine  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
fails = []


def schema(name):
    return json.loads((ROOT / "schemas" / f"{name}.schema.json").read_text())


def check(cond, msg):
    if not cond:
        fails.append(msg)


def v(instance, name, where):
    errs = list(jsonschema.Draft202012Validator(schema(name), format_checker=jsonschema.FormatChecker()).iter_errors(instance))
    for e in errs[:3]:
        fails.append(f"S: {where}: {e.message} at {list(e.path)}")


risks = [yaml.safe_load(f.read_text()) for f in sorted((ROOT / "rulepack" / "risks").glob("*.yaml"))]
for r in risks:
    v(r, "risk", r["id"])
slots = yaml.safe_load((ROOT / "rulepack" / "chat" / "conduct_slots.yaml").read_text())
v(slots, "conduct_slots", "conduct_slots.yaml")
v(yaml.safe_load((ROOT / "rulepack" / "sla" / "clauses.yaml").read_text()), "sla_clauses", "clauses.yaml")
man = ROOT / "rulepack" / "manifest.yaml"
if man.exists():
    v(yaml.safe_load(man.read_text()), "manifest", "manifest.yaml")
else:
    fails.append("S: rulepack/manifest.yaml missing")

for row in json.loads((ROOT / "fixtures" / "golden" / "trigger_profiles.json").read_text()):
    v(row["facts"], "derived_facts", f"profile {row['profile']}")
for name, a in check_fixtures.PRESETS.items():
    v(a, "intake_answers", f"preset {name}")
    v(engine.derive(a), "derived_facts", f"preset {name} facts")
cases = [json.loads(line) for line in (ROOT / "eval" / "extraction_cases.jsonl").read_text().splitlines() if line.strip()]
check(len(cases) >= 30, f"S3: only {len(cases)} eval cases")
for c in cases:
    v(c, "eval_case", c["id"])

env = celpy.Environment()
for r in risks:
    try:
        env.compile(r["trigger"])
        for var in r["variants"]:
            for ad in var.get("addenda", []):
                env.compile(ad["when"])
    except Exception as e:  # noqa: BLE001
        fails.append(f"S4: {r['id']} CEL does not compile: {e}")

# L1 em dashes
for p in list(ROOT.rglob("*.md")) + list(ROOT.rglob("*.yaml")) + list(ROOT.rglob("*.json")) + list(ROOT.rglob("*.jsonl")):
    if "\u2014" in p.read_text(errors="ignore"):
        fails.append(f"L1: em dash in {p.relative_to(ROOT)}")

# L2 placeholders
sample = engine.text_values(engine.derive(check_fixtures.PRESETS["saas"]), check_fixtures.PRESETS["saas"])
for r in risks:
    for var in r["variants"]:
        blob = json.dumps(var, ensure_ascii=False)
        for ph in set(re.findall(r"\{\{(\w+)\}\}", blob)):
            check(ph in sample, f"L2: {r['id']} uses undefined placeholder {ph}")
for s in slots["slots"]:
    for ph in set(re.findall(r"\{\{(\w+)\}\}", s["confirmed_clause"] + s["contradicted_clause"])):
        check(ph in sample, f"L2: slot {s['id']} uses undefined placeholder {ph}")
reg = yaml.safe_load((ROOT / "rulepack" / "sla" / "placeholders.yaml").read_text())["placeholders"]
tmpl = (ROOT / "rulepack" / "sla" / "template.md").read_text()
for ph in set(re.findall(r"\{\{(\w+)\}\}", tmpl)):
    check(ph in reg, f"L2: SLA placeholder {ph} not registered in placeholders.yaml")

# L3 wording for every side
for r in risks:
    roles = {var["role"] for var in r["variants"]}
    t = r["trigger"]
    need = {"provider"} if "role == 'provider'" in t else {"customer"} if "role == 'customer'" in t else {"provider", "customer"}
    covered = {"provider", "customer"} if "any" in roles else roles
    check(need <= covered, f"L3: {r['id']} can fire for {sorted(need - covered)} but has no wording")

# L4 slot links
by_slot = {}
for r in risks:
    for var in r["variants"]:
        if var.get("conduct_slot"):
            by_slot.setdefault(var["conduct_slot"], set()).add(r["id"])
for s in slots["slots"]:
    check(set(s["risks"]) == by_slot.get(s["id"], set()),
          f"L4: slot {s['id']} lists {sorted(s['risks'])}, risks point to it {sorted(by_slot.get(s['id'], set()))}")

# L5 ID sets
v3 = (ROOT / "src" / "risk_library_v3.md").read_text()
table_ids = set(re.findall(r"^\| (RL2-\d\d) \|", v3, re.M))
v2_ids = {e["id"] for e in json.loads((ROOT / "src" / "risk_library_v2_entries.json").read_text())}
file_ids = {r["id"] for r in risks}
check(table_ids == file_ids == v2_ids, f"L5: id sets differ {table_ids ^ file_ids} {v2_ids ^ file_ids}")
check(len(file_ids) == 38, f"L5: expected 38 live risks, found {len(file_ids)}")

# L6 rupee formatting
for x, want in [(0, "0"), (999, "999"), (1000, "1,000"), (100000, "1,00,000"), (1234567.5, "12,34,568"),
                (2500000000, "2,50,00,00,000"), (167500.0, "1,67,500"), (49.5, "50")]:
    check(engine.inr(x) == want, f"L6: inr({x}) = {engine.inr(x)}, want {want}")

# L7 OpenAPI
api = ROOT / "api" / "openapi.yaml"
try:
    validate_openapi(yaml.safe_load(api.read_text()))
except Exception as e:  # noqa: BLE001
    fails.append(f"L7: OpenAPI invalid: {str(e)[:300]}")

print("\n".join(fails) if fails else "ALL CHECKS PASS")
sys.exit(1 if fails else 0)
