"""Generate and check the golden fixtures.

1. Trigger parity: run tools/trigger_test_reference.py (the reference implementation),
   map each of its 30 profiles to derived facts, evaluate the CEL triggers in rulepack/risks,
   and fail if any profile fires a different set of risks.
2. Write fixtures/golden/trigger_profiles.json: facts, expected fired IDs, expected rank order
   and expected free three for every profile.
3. Run the three sample deals from the prototype (agency, saas, facility) through the full
   pipeline and write fixtures/golden/free_screen_<deal>.json and .md.

Run:  python3 tools/check_fixtures.py        (exit code 1 on any mismatch)
"""
import contextlib
import io
import json
import runpy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import engine  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GOLD = ROOT / "fixtures" / "golden"
GOLD.mkdir(parents=True, exist_ok=True)


def profile_to_facts(p):
    ent = {"prop": "proprietorship", "pvt": "company", "llp": "llp", "partnership": "partnership"}
    f = {
        "role": "provider" if p["role"] == "P" else "customer",
        "category": p["category"],
        "user_entity": ent[p["user_entity"]],
        "firm_registered": {"notsure": "not_sure"}.get(p["firm_registered"], p["firm_registered"]),
        "annual_fee_value": float(p["annual_fee"]),
        "fee_model": "milestones" if p["fee_model"] == "milestones" else "fixed",
        "billing_frequency": "monthly",
        "billing_timing": "after_period" if p["billing"] == "arrears" else "in_advance",
        "payment_days": int(p["payment_days"]),
        "initial_term_months": int(p["term"]),
        "termination_notice_days": int(p["notice"]),
        "provider_msme": {"notsure": "not_sure"}.get(p["provider_msme"], p["provider_msme"]),
        "personal_data": {"contact": "contact_only"}.get(p["personal_data"], p["personal_data"]),
        "sensitive_data": bool(p["sensitive"]),
        "data_abroad": bool(p["abroad"]),
        "onsite": bool(p["onsite"]),
        "guards": bool(p["guards"]),
        "subcontractors": bool(p["subs"]),
        "core_activity": bool(p["core"]),
        "security_asked": bool(p["security_asked"]),
        "group_involved": bool(p["group"]),
        "their_arbitration": bool(p["their_arbitration"]),
        "provider_gst_registered": bool(p["provider_gst"]),
        "scope_short": bool(p["scope_short"]),
        "sl_uptime": bool(p["sl_uptime"]),
        "chat_only": bool(p["chat_only"]),
        "court_home": bool(p["court_home"]),
        "customer_is_company": bool(p["customer_company"]),
    }
    if f["fee_model"] == "milestones":
        f["milestones_per_year"] = p["milestones_per_year"]
    f.update(engine.compute_values(f))
    return f


def fired_ranked(f, risks):
    out = []
    for r in risks:
        if engine.cel(r["trigger"], f):
            var = engine.pick_variant(r, f["role"])
            assert var, (r["id"], f["role"])
            rv = var.get("ranking_value")
            out.append({"id": r["id"], "group": var["group"], "tier": var.get("tier"), "severity": var["severity"],
                        "ranking_rupees": f[rv] if isinstance(rv, str) else (rv or 0), "slot_state": "unknown"})
    return sorted(out, key=engine.rank_key)


def trigger_parity():
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        ref = runpy.run_path(str(ROOT / "tools" / "trigger_test_reference.py"))
    risks, _, _ = engine.load_pack()
    errors, rows, min_other = [], [], 99
    for p in ref["profiles"]:
        expected = sorted(rid.split(" ")[0] for rid, fn in ref["RULES"] if fn(p))
        f = profile_to_facts(p)
        ranked = fired_ranked(f, risks)
        got = sorted(x["id"] for x in ranked)
        if got != expected:
            errors.append((p["id"], sorted(set(got) ^ set(expected))))
        others = [x["id"] for x in ranked if x["group"] == "other_side"]
        min_other = min(min_other, len(others))
        rows.append({"profile": p["id"], "facts": f, "expected_fired": expected,
                     "expected_rank_order": [x["id"] for x in ranked], "expected_free_three": others[:3]})
    (GOLD / "trigger_profiles.json").write_text(json.dumps(rows, indent=1))
    return errors, min_other, rows


PRESETS = {
    # Mapped from PRESETS in the prototype (src of sim/template.html), field for field.
    "agency": dict(role="provider", user_name="Pixel Lane Studio", other_name="Harbour Foods Private Limited",
                   email="hello@pixellane.in", category="agency",
                   service_description="Monthly social media management: 12 posts and 4 reels a month, paid ad campaign setup and a monthly report.",
                   exclusions="ad spend, photo shoots and influencer fees", effective_date="2026-12-01", initial_term_months=12,
                   fee_amount=75000, fee_unit="month", billing_frequency="monthly", billing_timing="after_period", payment_days=30,
                   service_location="remote", support_channels="whatsapp_only", termination_notice_days=30, personal_data="contact_only",
                   user_city="Navi Mumbai", court_city="Bengaluru", user_entity_answer="proprietorship", provider_msme="not_sure",
                   their_paper="no", customer_type="none", security_asked=False, group_answer="no", subcontractors=True),
    "saas": dict(role="customer", user_name="Veda Clinics Pvt Ltd", other_name="CloudNest Technologies LLP",
                 email="ops@vedaclinics.in", category="saas",
                 service_description="Hosted patient appointment and billing software for 6 clinics, with data backups, updates and support.",
                 exclusions="custom development and data migration from the old system", effective_date="2026-12-15",
                 initial_term_months=24, fee_amount=150000, fee_unit="month", billing_frequency="quarterly", billing_timing="in_advance",
                 payment_days=30, uptime_target="99.9", service_location="remote", support_channels="email_portal", termination_notice_days=60,
                 personal_data="yes", user_city="Pune", court_city="Bengaluru", provider_msme="yes", their_paper="yes_arbitration",
                 customer_type="none", sensitive_categories=["health"], group_answer="no"),
    "facility": dict(role="provider", user_name="Shree Ganesh Facility Services", other_name="Orbit Malls Limited",
                     email="accounts@shreeganeshfs.in", category="facility",
                     service_description="Housekeeping and security for one shopping mall: 40 housekeeping staff and 12 security guards in three shifts, with daily checklists.",
                     exclusions="cleaning chemicals beyond the agreed list, pest control", effective_date="2026-11-20",
                     initial_term_months=24, fee_amount=300000, fee_unit="month", billing_frequency="monthly", billing_timing="after_period",
                     payment_days=45, service_location="customer_premises", support_channels="email_phone", termination_notice_days=30, onsite=True, user_city="Thane",
                     court_city="Thane", user_entity_answer="partnership", firm_registered="no", provider_msme="yes",
                     their_paper="yes_no_arbitration", customer_type="none", security_asked=True, group_answer="no", guards=True,
                     provider_gst_registered=True),
}


def presets():
    summary = {}
    for name, a in PRESETS.items():
        res = engine.evaluate(a)
        (GOLD / f"free_screen_{name}.json").write_text(json.dumps(
            {"answers": a, "free_three": res["free_three"],
             "ranked": [{k: x[k] for k in ("rank", "id", "group", "tier", "severity", "ranking_rupees", "title", "text")} for x in res["ranked"]]},
            indent=1, ensure_ascii=False))
        md = [f"# Golden free screen: {name}", "", "Generated by tools/check_fixtures.py. The production renderer must match this text exactly.", ""]
        for x in res["ranked"]:
            if x["id"] in res["free_three"]:
                md += [f"## {x['rank']}. {x['title']}", "", x["text"], ""]
        md += ["## Locked (shown by title only on the free screen)", ""]
        md += [f"- {x['rank']}. {x['title']} ({x['severity']}{', own duty' if x['group'] == 'own_duty' else ''})"
               for x in res["ranked"] if x["id"] not in res["free_three"]]
        (GOLD / f"free_screen_{name}.md").write_text("\n".join(md) + "\n")
        summary[name] = res["free_three"]
    return summary


def milestone_count_validation():
    answers = dict(PRESETS["agency"], fee_unit="milestone", fee_amount=10000, milestones_per_year=3,
                   billing_frequency="quarterly", billing_timing="after_period", payment_days=30)
    facts = engine.derive(answers)
    assert facts["annual_fee_value"] == 30000
    assert facts["credit_exposure"] == 2500 * (4 + 37 / 30)
    monthly = engine.derive(dict(answers, billing_frequency="monthly"))
    assert monthly["credit_exposure"] == facts["credit_exposure"]
    ten_milestone_deal = engine.derive(dict(answers, fee_amount=12000, milestones_per_year=10))
    assert ten_milestone_deal["annual_fee_value"] == 120000
    assert ten_milestone_deal["monthly_fee"] == 10000
    assert ten_milestone_deal["cap_amount"] == 120000
    assert ten_milestone_deal["credit_exposure"] == 10000 * (3 + 37 / 30)
    monthly_ten_milestone_deal = engine.derive(dict(answers, fee_amount=12000, milestones_per_year=10,
                                                   billing_frequency="monthly"))
    assert monthly_ten_milestone_deal["credit_exposure"] == 10000 * (12 / 10 + 37 / 30)
    integral_float = engine.derive(dict(answers, milestones_per_year=3.0))
    assert integral_float["milestones_per_year"] == 3
    assert integral_float["annual_fee_value"] == 30000
    float_facts = dict(integral_float, milestones_per_year=3.0)
    assert engine.compute_values(float_facts)["credit_exposure"] == 2500 * (4 + 37 / 30)

    quarterly_batch = engine.derive(dict(answers, fee_amount=50000, milestones_per_year=12))
    monthly_batch = engine.derive(dict(answers, fee_amount=50000, milestones_per_year=12, billing_frequency="monthly"))
    assert quarterly_batch["credit_exposure"] == 50000 * (3 + 37 / 30)
    assert monthly_batch["credit_exposure"] == 50000 * (1 + 37 / 30)

    company_arrears = dict(PRESETS["agency"], other_name="Example Customer Limited", fee_unit="milestone",
                           fee_amount=360000, milestones_per_year=1, billing_timing="after_period",
                           payment_days=30)
    company_facts = engine.derive(company_arrears)
    assert company_facts["credit_exposure"] == 397000
    assert "RL2-23" in {risk["id"] for risk in engine.evaluate(company_arrears)["ranked"]}

    invalid_counts = (None, 0, 53, 3.5, True, "3", float("nan"))
    for count in invalid_counts:
        invalid = dict(answers)
        if count is None:
            invalid.pop("milestones_per_year")
        else:
            invalid["milestones_per_year"] = count
        try:
            engine.derive(invalid)
        except ValueError as error:
            assert "milestones_per_year" in str(error)
        else:
            raise AssertionError(f"invalid milestone count accepted: {count!r}")


def msme_payment_cap():
    msme = engine.derive(dict(PRESETS["facility"], payment_days=60))
    assert msme["payment_days"] == 45
    assert msme["credit_exposure"] == 300000 * (1 + 52 / 30)

    non_msme = engine.derive(dict(PRESETS["facility"], provider_msme="no", payment_days=60))
    assert non_msme["payment_days"] == 60
    assert non_msme["credit_exposure"] == 300000 * (1 + 67 / 30)


def service_location_derivation():
    for location, expected_onsite in (("customer_premises", True), ("hybrid", True),
                                     ("remote", False), ("provider_premises", False)):
        answers = dict(PRESETS["facility"], role="customer", service_location=location)
        answers.pop("onsite", None)
        facts = engine.derive(answers)
        assert facts["onsite"] is expected_onsite
        risk_ids = {risk["id"] for risk in engine.evaluate(answers)["ranked"]}
        assert ("RL2-06" in risk_ids) is expected_onsite


if __name__ == "__main__":
    errors, min_other, rows = trigger_parity()
    print("trigger parity:", "PASS (30/30 profiles identical)" if not errors else f"FAIL {errors}")
    print("fewest other-side risks on any profile:", min_other)
    print("free three per sample deal:", presets())
    milestone_count_validation()
    print("milestone count validation: PASS (required integer 1–52)")
    msme_payment_cap()
    print("MSME payment cap: PASS (45-day cap is reflected in risk exposure)")
    service_location_derivation()
    print("service location derivation: PASS (premises and hybrid fire RL2-06; remote and provider premises do not)")
    sys.exit(1 if errors else 0)
