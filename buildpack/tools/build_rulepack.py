"""Build the rule pack data files from the source snapshots.

Inputs (snapshots in ../src, taken 7 Nov 2026):
  risk_library_v3.md            client wording, groups, tiers, conduct slots (Claude Docs tab rev 1)
  risk_library_v2_entries.json  law, limits, fix, reported case for each risk (v2 tab, extracted 6 Nov 2026)
  free_sla_draft.md             the free SLA template (Claude Docs tab rev 10)

Trigger expressions are written in CEL (Common Expression Language) and were
translated by hand from tools/trigger_test_reference.py. tools/check_fixtures.py
proves the translation: it evaluates every CEL trigger on the 30 reference
profiles and compares the result with the reference script, risk for risk.

Run:  python3 tools/build_rulepack.py
"""
import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
OUT = ROOT / "rulepack"
PACK_VERSION = yaml.safe_load((OUT / "values.yaml").read_text())["pack_version"]

LABOUR = "['facility', 'staffing', 'bpo', 'logistics']"
CREATIVE_TECH = "['software', 'agency', 'consulting']"
CRITICAL = "['saas', 'it_support', 'logistics', 'bpo']"
IT = "['saas', 'it_support', 'software']"
CO = "['company', 'llp']"

# id: (severity, CEL trigger, {role: (group, tier, ranking_value, slot)})
# role "any" means the same wording and placement for both sides.
# ranking_value is a value name from values.yaml or a constant in rupees.
CONFIG = {
    "RL2-01": ("Critical", "user_entity == 'partnership' && firm_registered != 'yes'",
               {"provider": ("other_side", "B", "contract_value", "keeps_working_when_unpaid"),
                "customer": ("other_side", "B", "contract_value", None)}),
    "RL2-02": ("Critical", f"role == 'customer' && category in {CREATIVE_TECH}",
               {"customer": ("other_side", "B", "contract_value", None)}),
    "RL2-03": ("Serious", "role == 'provider' && user_entity in ['proprietorship', 'partnership']",
               {"provider": ("other_side", "A", "super_cap_amount", None)}),
    "RL2-04": ("Critical", "role == 'customer' && personal_data == 'yes'",
               {"customer": ("other_side", "A", 2500000000, "checked_data_security")}),
    "RL2-05": ("Critical", "personal_data == 'yes' && (sensitive_data || data_abroad)",
               {"customer": ("other_side", "A", 2000000000, "checked_data_security"),
                "provider": ("other_side", "A", "super_cap_amount", None)}),
    "RL2-06": ("Critical", f"role == 'customer' && onsite && category in {LABOUR}",
               {"customer": ("other_side", "A", "annual_fee_value", "checks_contractor_compliance")}),
    "RL2-07": ({"customer": "Critical", "provider": "Serious"}, "category == 'facility' && guards",
               {"customer": ("other_side", "C", "gst_on_fee", None),
                "provider": ("own_duty", None, None, None)}),
    "RL2-09": ("Critical", "role == 'provider' && security_asked",
               {"provider": ("other_side", "B", "contract_value", None)}),
    "RL2-11": ("Serious", "role == 'provider' && provider_msme in ['no', 'not_sure']",
               {"provider": ("other_side", "C", "credit_exposure", "keeps_working_when_unpaid")}),
    "RL2-12": ("Serious", "role == 'customer' && provider_msme == 'yes'",
               {"customer": ("other_side", "C", "annual_fee_value", None)}),
    "RL2-13": ("Serious", "role == 'provider' && (scope_short || fee_model == 'milestones')",
               {"provider": ("other_side", "C", "monthly_fee", "extra_work_agreed_how")}),
    "RL2-14": ("Serious", "group_involved",
               {"any": ("other_side", "B", "contract_value", None)}),
    "RL2-15": ("Serious", f"role == 'provider' && subcontractors && category in {CREATIVE_TECH}",
               {"provider": ("other_side", "B", "contract_value", None)}),
    "RL2-16": ("Serious", f"role == 'customer' && (category in {CRITICAL} || annual_fee_value >= 600000.0)",
               {"customer": ("other_side", "A", "cap_amount", "dependence_on_service")}),
    "RL2-17": ("Serious", "role == 'customer' && category in ['staffing', 'bpo'] && core_activity",
               {"customer": ("other_side", "A", "annual_fee_value", "who_supervises_workers")}),
    "RL2-18": ("Serious", "role == 'provider' && category in ['software', 'it_support', 'bpo', 'staffing', 'consulting'] && (onsite || initial_term_months >= 6)",
               {"provider": ("other_side", "C", "monthly_fee", "key_people_on_site")}),
    "RL2-19": ("Serious", "chat_only",
               {"any": ("other_side", "C", "monthly_fee", "how_followups_happen")}),
    "RL2-20": ("Serious", "role == 'provider' && termination_notice_days <= 30 && initial_term_months >= 12",
               {"provider": ("other_side", "B", "walkaway_loss", "hiring_for_contract")}),
    "RL2-21": ("Serious", "!court_home",
               {"any": ("other_side", "C", "monthly_fee", None)}),
    "RL2-22": ("Serious", "their_arbitration",
               {"any": ("other_side", "C", "monthly_fee", None)}),
    "RL2-23": ("Notable", "role == 'provider' && customer_is_company && billing_timing == 'after_period' && credit_exposure >= 200000.0",
               {"provider": ("other_side", "C", "credit_exposure", "keeps_working_when_unpaid")}),
    "RL2-24": ("Serious", "role == 'customer' && user_entity in ['company', 'llp', 'partnership'] && annual_fee_value >= 100000.0",
               {"customer": ("own_duty", None, None, None)}),
    "RL2-25": ("Serious", "role == 'provider' && !provider_gst_registered && annual_fee_value >= 1500000.0",
               {"provider": ("own_duty", None, None, None)}),
    "RL2-26": ("Notable", f"role == 'customer' && user_entity in {CO}",
               {"customer": ("own_duty", None, None, None)}),
    "RL2-27": ("Notable", "role == 'customer' && user_entity == 'company' && provider_msme == 'yes'",
               {"customer": ("own_duty", None, None, None)}),
    "RL2-28": ("Serious", f"user_entity in {CO} && (category in {IT} || personal_data == 'yes')",
               {"any": ("own_duty", None, None, None)}),
    "RL2-29": ("Notable", "role == 'provider'",
               {"provider": ("other_side", "C", "credit_exposure", "how_followups_happen")}),
    "RL2-30": ("Notable", "annual_fee_value >= 300000.0",
               {"any": ("own_duty", None, None, None)}),
    "RL2-31": ("Notable", f"role == 'provider' && user_entity in {CO}",
               {"provider": ("other_side", "B", "cap_amount", None)}),
    "RL2-32": ("Serious", "role == 'customer' && (category in ['software', 'agency', 'consulting', 'saas'] || onsite)",
               {"customer": ("other_side", "A", "cap_amount", None)}),
    "RL2-33": ("Serious", "role == 'customer' && category in ['saas', 'it_support', 'bpo', 'software']",
               {"customer": ("other_side", "B", "contract_value", "keeps_own_copy")}),
    "RL2-34": ("Notable", "role == 'customer' && category in ['software', 'agency', 'consulting', 'it_support', 'bpo', 'saas']",
               {"customer": ("other_side", "C", "monthly_fee", None)}),
    "RL2-35": ("Notable", f"role == 'provider' && (category in {LABOUR} || initial_term_months >= 24)",
               {"provider": ("other_side", "C", "monthly_fee", None)}),
    "RL2-36": ("Notable", f"role == 'customer' && (sl_uptime || category in {CRITICAL})",
               {"customer": ("other_side", "C", "monthly_fee", "how_followups_happen")}),
    "RL2-37": ("Notable", "category in ['software', 'saas', 'consulting']",
               {"any": ("other_side", "C", "monthly_fee", None)}),
    "RL2-38": ("Serious", "category in ['agency', 'software']",
               {"customer": ("other_side", "B", "contract_value", "reviews_before_publishing"),
                "provider": ("own_duty", None, None, None)}),
    "RL2-39": ("Serious", "category == 'agency'",
               {"customer": ("other_side", "B", "contract_value", "reviews_before_publishing"),
                "provider": ("other_side", "B", "contract_value", None)}),
    "RL2-40": ("Serious", "role == 'customer' && category == 'logistics'",
               {"customer": ("other_side", "A", "annual_fee_value", None)}),
}

# Authority status, recorded so the app and the reviewer know which
# propositions are fragile. "settled" means no known reference, appeal or
# commencement issue as of the v2 check on 6 Nov 2026.
STATUS = {
    "RL2-01": ("recent", "Reyvish (SC, 28 Feb 2025) dismissed an SLP; confirm the reasoning relied on."),
    "RL2-02": ("interim", "Pine Labs v Gemalto (Del HC, 2011) is an interim order."),
    "RL2-04": ("prospective", "DPDP Act s. 8 and penalties apply from May 2027 (18 months after the Rules of 13 Nov 2025)."),
    "RL2-05": ("prospective", "DPDP penalties from May 2027; IT Act s. 43A and SPDI Rules apply until then."),
    "RL2-11": ("referred", "Silpi Industries (SC, 2021) referred to a larger bench in NBCC v State of West Bengal (SC, 2025)."),
    "RL2-24": ("new_statute", "Income-tax Act, 2025 section numbers; re-check against the in-force text."),
    "RL2-28": ("settled", "CERT-In Directions, 28 Apr 2022."),
}


def parse_v3():
    text = (SRC / "risk_library_v3.md").read_text()
    other, duties = text.split("## Your own legal duties in this deal")
    duties, slots_part = duties.split("## Tailoring the \"and\" clause from the chat")
    out = {}
    for section, is_duty in ((other, False), (duties, True)):
        for block in re.split(r"\n(?=### RL2-)", section):
            m = re.match(r"### (RL2-\d\d)( \(provider\))? · (.+)", block)
            if not m:
                continue
            rid, prov, title = m.group(1), bool(m.group(2)), m.group(3).strip()
            entry = out.setdefault(rid, {"variants": {}})
            shown = re.search(r"\*\*Shown to:\*\* (.+)", block)
            if shown and not is_duty:
                entry["shown_to"] = shown.group(1).strip()
            for vm in re.finditer(r"\*\*Client sees(?: \((provider|customer)\))?:\*\* \"(.+)\"", block):
                role = vm.group(1) or ("provider" if prov else "default")
                entry["variants"][role] = {"title": title, "text": vm.group(2)}
    rows = re.findall(r"^\| (\w+) \| \"(.+?)\" (.+?) \| \"(.+?)\" \| (.+?) \|$", slots_part, re.M)
    return out, rows


def split_clauses(text):
    """Split an other-side sentence into its If / and / then parts."""
    m = re.match(r"(If .+?), (and .+?), (then .+)$", text)
    if not m:
        raise ValueError("cannot split: " + text[:80])
    return {"if": m.group(1), "and": m.group(2), "then": m.group(3)}


def addenda(text):
    """Turn '[If software] sentence' tails into conditional addenda."""
    adds = []
    m = re.search(r" \[If software\] (.+)$", text)
    if m:
        adds.append({"when": "category == 'software'", "text": m.group(1)})
        text = text[: m.start()]
    return text, adds


SLOT_DEF = {
    # slot: (options -> state, contradicted clause, applies-when CEL)
    "keeps_working_when_unpaid": ({"keep_working": "confirmed", "pause_work": "contradicted", "depends": "unknown"},
                                  "and you ever keep working while a payment is late"),
    "how_followups_happen": ({"calls_whatsapp": "confirmed", "email": "contradicted", "formal_letter": "contradicted"},
                             "and you ever chase a payment or a problem only on calls or WhatsApp"),
    "extra_work_agreed_how": ({"call_whatsapp": "confirmed", "just_do_it": "confirmed", "email_with_price": "contradicted"},
                              "and you ever agree extra work on a call or WhatsApp without a written price"),
    "hiring_for_contract": ({"yes": "confirmed", "no": "contradicted"},
                            "and you ever commit people or costs on the strength of the full term"),
    "key_people_on_site": ({"yes": "confirmed", "no": "contradicted"},
                           "and your people ever work closely with its team"),
    "checked_data_security": ({"no": "confirmed", "yes": "contradicted"},
                              "and its security ever falls short of what you were shown"),
    "checks_contractor_compliance": ({"no": "confirmed", "yes": "contradicted"},
                                     "and you ever pay its invoice without proof that the workers were paid"),
    "dependence_on_service": ({"would_stop": "confirmed", "would_manage": "unknown", "little_effect": "contradicted"},
                              "and your business ever comes to rely on the service"),
    "who_supervises_workers": ({"our_managers": "confirmed", "contractor_supervisor": "contradicted"},
                               "and your managers ever direct and supervise them like your own staff"),
    "keeps_own_copy": ({"no": "confirmed", "yes": "contradicted"},
                       "and your own copy is ever incomplete or out of date"),
    "reviews_before_publishing": ({"no": "confirmed", "yes": "contradicted"},
                                  "and you ever publish work or claims without checking them"),
}


def main():
    v3, slot_rows = parse_v3()
    v2 = {e["id"]: e for e in json.loads((SRC / "risk_library_v2_entries.json").read_text())}
    assert set(v3) == set(CONFIG) == set(v2), (set(CONFIG) ^ set(v3), set(CONFIG) ^ set(v2))

    # Slots
    slots = []
    for name, question, options, confirmed, risks in slot_rows:
        mapping, contradicted = SLOT_DEF[name]
        labels = [o.strip() for o in options.split(" / ")]
        assert len(labels) == len(mapping), (name, labels)
        slots.append({
            "id": name,
            "question": question,
            "options": [{"value": v, "label": l, "state": s} for (v, s), l in zip(mapping.items(), labels)],
            "confirmed_clause": confirmed,
            "contradicted_clause": contradicted,
            "contradicted_clause_status": "drafted 7 Nov 2026, not yet reviewed by the advocate",
            "risks": [r.strip() for r in risks.split(",")],
        })
    (OUT / "chat" / "conduct_slots.yaml").write_text(yaml.safe_dump({"slots": slots}, sort_keys=False, allow_unicode=True, width=200))

    # Risks
    for rid, (sev, trig, placements) in CONFIG.items():
        src = v3[rid]
        e = v2[rid]
        variants = []
        for role, (group, tier, rank, slot) in placements.items():
            vkey = role if role in src["variants"] else "default"
            if role == "provider" and rid in ("RL2-07", "RL2-38"):
                vkey = "provider"
            elif rid in ("RL2-07", "RL2-38") and role == "customer":
                vkey = "default"
            w = src["variants"][vkey]
            text, adds = addenda(w["text"])
            var = {
                "role": role,
                "group": group,
                "severity": sev[role] if isinstance(sev, dict) else sev,
                "title": w["title"],
            }
            if group == "other_side":
                var["tier"] = tier
                var["ranking_value"] = rank
                var["wording"] = split_clauses(text)
            else:
                var["wording"] = {"duty": text}
            if adds:
                var["addenda"] = adds
            if slot:
                var["conduct_slot"] = slot
            variants.append(var)
        status, note = STATUS.get(rid, ("settled", "No known reference, appeal or commencement issue at the v2 check."))
        rec = {
            "id": rid,
            "pack_version": PACK_VERSION,
            "short_name": e["title"],
            "shown_to": src.get("shown_to", "the user, on their own duties"),
            "trigger": trig,
            "variants": variants,
            "authorities": {
                "law": e["law"],
                "reported_case": e.get("happened", ""),
                "status": status,
                "status_note": note,
                "verified_on": "2026-11-06",
                "verified_by": "drafted and checked by Claude against bare acts and reports; advocate sign-off pending",
            },
            "limits": e["limits"],
            "fix": e["fix"],
            "v2_fires_note": e["fires"],
        }
        (OUT / "risks" / f"{rid}.yaml").write_text(yaml.safe_dump(rec, sort_keys=False, allow_unicode=True, width=200))
    print("wrote", len(CONFIG), "risks and", len(slots), "slots")


if __name__ == "__main__":
    main()
