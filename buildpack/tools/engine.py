"""Reference implementation of the deterministic core: derive -> values -> triggers -> ranking -> rendering.

This is the executable form of docs/03-rule-pack-spec.md. The production engine may be
written in any language, but on the same inputs it must produce exactly the outputs this
module produces (see fixtures/golden and docs/10-test-plan.md).
"""
import math
import re
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import celpy
import yaml

ROOT = Path(__file__).resolve().parent.parent
PACK = ROOT / "rulepack"

COMPANY_RE = re.compile(r"(private limited|pvt\.? ?ltd|\bltd\b|\blimited\b|\bopc\b)", re.I)
LLP_RE = re.compile(r"\bllp\b", re.I)
IT_CATS = {"saas", "it_support", "software"}
MH_CITIES = {"mumbai", "navi mumbai", "pune", "thane", "nagpur", "nashik", "aurangabad", "kolhapur", "solapur"}
ENTITY_TEXT = {"proprietorship": "sole proprietorship", "partnership": "partnership firm", "company": "company",
               "llp": "limited liability partnership", "trust_society": "trust or society"}
SENSITIVE_TEXT = {"bank_card": "bank or card details", "health": "health records", "biometrics": "biometrics",
                  "passwords": "passwords", "children": "children's data"}

_env = celpy.Environment()
_cache = {}


def milestone_count(value):
    """Normalize an integer-valued JSON number without accepting booleans."""
    if isinstance(value, bool):
        raise ValueError("milestones_per_year must be an integer from 1 to 52 for milestone fees")
    if isinstance(value, int):
        count = value
    elif isinstance(value, float) and math.isfinite(value) and value.is_integer():
        count = int(value)
    else:
        raise ValueError("milestones_per_year must be an integer from 1 to 52 for milestone fees")
    if not 1 <= count <= 52:
        raise ValueError("milestones_per_year must be an integer from 1 to 52 for milestone fees")
    return count


def cel(expr, facts):
    if expr not in _cache:
        _cache[expr] = _env.program(_env.compile(expr))
    return bool(_cache[expr].evaluate(celpy.json_to_cel(facts)))


def load_pack():
    risks = [yaml.safe_load(f.read_text()) for f in sorted((PACK / "risks").glob("RL2-*.yaml"))]
    slots = {s["id"]: s for s in yaml.safe_load((PACK / "chat" / "conduct_slots.yaml").read_text())["slots"]}
    values = yaml.safe_load((PACK / "values.yaml").read_text())
    return risks, slots, values


def entity_from_name(name):
    if LLP_RE.search(name or ""):
        return "llp"
    if COMPANY_RE.search(name or ""):
        return "company"
    return None


def derive(a):
    """Intake answers (schemas/intake_answers.schema.json) -> derived facts."""
    f = {}
    f["role"] = a["role"]
    f["category"] = a["category"]
    user_ent = entity_from_name(a["user_name"]) or a.get("user_entity_answer") or "proprietorship"
    other_ent = entity_from_name(a["other_name"])  # None = not known / not a company
    f["user_entity"] = user_ent
    f["other_entity"] = other_ent or "unknown"
    f["provider_entity"] = user_ent if a["role"] == "provider" else f["other_entity"]
    f["customer_entity"] = user_ent if a["role"] == "customer" else f["other_entity"]
    f["customer_is_company"] = f["customer_entity"] in ("company", "llp")
    f["firm_registered"] = a.get("firm_registered") or "not_asked"
    unit = a.get("fee_unit", "month")
    fee = float(a["fee_amount"])
    if unit == "milestone":
        milestones_per_year = milestone_count(a.get("milestones_per_year"))
        per_year = milestones_per_year
        f["milestones_per_year"] = milestones_per_year
    else:
        per_year = {"month": 12, "year": 1}[unit]
    f["annual_fee_value"] = float(fee * per_year)
    f["fee_model"] = "milestones" if unit == "milestone" else "fixed"
    f["billing_frequency"] = a.get("billing_frequency", "monthly")
    f["billing_timing"] = a.get("billing_timing", "after_period")
    f["provider_msme"] = a.get("provider_msme", "not_sure")
    payment_days = int(a.get("payment_days", 30))
    f["payment_days"] = min(payment_days, 45) if f["provider_msme"] == "yes" else payment_days
    f["initial_term_months"] = int(a.get("initial_term_months", 12))
    f["termination_notice_days"] = int(a.get("termination_notice_days", 60))
    f["personal_data"] = a.get("personal_data", "no")
    sens = [s for s in a.get("sensitive_categories", []) if s not in ("none", "abroad")]
    f["sensitive_data"] = bool(sens)
    f["sensitive_list"] = sens
    f["data_abroad"] = "abroad" in a.get("sensitive_categories", [])
    service_location = a.get("service_location")
    f["onsite"] = service_location in ("customer_premises", "hybrid") if service_location else bool(a.get("onsite", False))
    f["guards"] = bool(a.get("guards", False))
    f["subcontractors"] = bool(a.get("subcontractors", False))
    f["core_activity"] = bool(a.get("core_activity", False))
    f["security_asked"] = bool(a.get("security_asked", False))
    f["group_involved"] = a.get("group_answer", "no") != "no"
    f["group_role"] = {"pay": "pay for the work", "receive_direct": "receive or direct the work"}.get(a.get("group_answer"), "be involved")
    f["their_arbitration"] = a.get("their_paper") == "yes_arbitration"
    f["provider_gst_registered"] = bool(a.get("provider_gst_registered", True))
    f["scope_short"] = len(a.get("service_description", "")) < 300
    f["sl_uptime"] = a.get("uptime_target", "none") not in ("none", None)
    f["chat_only"] = a.get("support_channels") == "whatsapp_only"
    f["user_city"] = a["user_city"]
    f["court_city"] = a.get("court_city") or a["user_city"]
    f["court_home"] = f["court_city"].strip().lower() == f["user_city"].strip().lower()
    f["user_state"] = "Maharashtra" if a["user_city"].strip().lower() in MH_CITIES else "other"
    f["breach_notice_hours"] = 4 if a["category"] in IT_CATS else 24
    f["routes_to_review"] = a.get("customer_type", "none") != "none"
    f.update(compute_values(f))
    return f


def compute_values(f, constants=None):
    c = constants or yaml.safe_load((PACK / "values.yaml").read_text())["constants"]
    m = f["annual_fee_value"] / 12
    if f["billing_timing"] != "after_period":
        arrears = 0
    elif f["fee_model"] == "milestones":
        count = milestone_count(f.get("milestones_per_year"))
        invoice_months = 3 if f["billing_frequency"] == "quarterly" else 1
        arrears = max(12 / count, invoice_months)
    else:
        arrears = 3 if f["billing_frequency"] == "quarterly" else 1
    notice_cost = m * f["termination_notice_days"] / 30
    cap = m * 12
    return {
        "monthly_fee": m,
        "contract_value": m * f["initial_term_months"],
        "cap_amount": cap,
        "super_cap_amount": cap * 2,
        "notice_cost": notice_cost,
        "walkaway_loss": max(0.0, m * (f["initial_term_months"] - 2) - notice_cost),
        "credit_exposure": m * (arrears + (f["payment_days"] + 7) / 30),
        "gst_on_fee": f["annual_fee_value"] * c["gst_rate_percent"] / 100,
        "msme_rate": c["msme_rate_percent"],
    }


def inr(x):
    """Indian digit grouping, nearest rupee, half up: 1234567.5 -> '12,34,568'."""
    n = int(Decimal(str(x)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    s = str(abs(n))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        head = ",".join(re.findall(r"\d{1,2}(?=(?:\d{2})*$)", head))
        s = head + "," + tail
    return ("-" if n < 0 else "") + s


def text_values(f, a):
    prov = a["user_name"] if a["role"] == "provider" else a["other_name"]
    cust = a["user_name"] if a["role"] == "customer" else a["other_name"]
    sens = [SENSITIVE_TEXT[s] for s in f["sensitive_list"]]
    sens_txt = (", ".join(sens[:-1]) + " and " + sens[-1]) if len(sens) > 1 else (sens[0] if sens else "personal data")
    v = {
        "provider_name": prov, "customer_name": cust, "user_party_name": a["user_name"], "other_party_name": a["other_name"],
        "court_city": f["court_city"], "user_city": f["user_city"],
        "initial_term_months": str(f["initial_term_months"]), "termination_notice_days": str(f["termination_notice_days"]),
        "user_entity_type": ENTITY_TEXT.get(f["user_entity"], "business"), "sensitive_data_categories": sens_txt,
        "group_role": f["group_role"], "msme_rate": f"{f['msme_rate']:.2f}",
    }
    for k in ("contract_value", "cap_amount", "super_cap_amount", "walkaway_loss", "credit_exposure", "gst_on_fee",
              "annual_fee_value", "monthly_fee", "notice_cost"):
        v[k] = inr(f[k])
    return v


def fill(s, v):
    def rep(m):
        if m.group(1) not in v:
            raise KeyError("undefined placeholder " + m.group(1))
        return v[m.group(1)]
    return re.sub(r"\{\{(\w+)\}\}", rep, s)


def pick_variant(risk, role):
    for var in risk["variants"]:
        if var["role"] in (role, "any"):
            return var
    return None


def evaluate(answers, slot_answers=None):
    """Returns {facts, values, ranked: [...], free_three: [...]}"""
    risks, slots, _ = load_pack()
    f = derive(answers)
    v = text_values(f, answers)
    slot_answers = slot_answers or {}
    states = {}
    for sid, val in slot_answers.items():
        opt = next(o for o in slots[sid]["options"] if o["value"] == val)
        states[sid] = opt["state"]
    fired = []
    for r in risks:
        if not cel(r["trigger"], f):
            continue
        var = pick_variant(r, f["role"])
        if var is None:
            raise ValueError(f"{r['id']} fired for {f['role']} but has no wording for that role")
        state = states.get(var.get("conduct_slot"), "unknown") if var.get("conduct_slot") else "n/a"
        rv = var.get("ranking_value")
        rupees = f[rv] if isinstance(rv, str) else (rv or 0)
        fired.append({"id": r["id"], "group": var["group"], "tier": var.get("tier"), "severity": var["severity"],
                      "ranking_rupees": rupees, "slot": var.get("conduct_slot"), "slot_state": state,
                      "title": fill(var["title"], v), "text": render(var, v, f, slots, state)})
    ranked = sorted(fired, key=rank_key)
    for i, x in enumerate(ranked, 1):
        x["rank"] = i
    free = [x for x in ranked if x["group"] == "other_side"][:3]
    return {"facts": f, "values": v, "ranked": ranked, "free_three": [x["id"] for x in free]}


SEV = {"Critical": 0, "Serious": 1, "Notable": 2}
TIER = {"A": 0, "B": 1, "C": 2, None: 3}


def rank_key(x):
    return (0 if x["group"] == "other_side" else 1,
            TIER[x["tier"]],
            1 if x["slot_state"] == "contradicted" else 0,
            SEV[x["severity"]],
            -x["ranking_rupees"],
            x["id"])


def render(var, v, f, slots, state):
    w = var["wording"]
    if "duty" in w:
        text = w["duty"]
    else:
        mid = w["and"]
        if var.get("conduct_slot") and state == "confirmed":
            mid = slots[var["conduct_slot"]]["confirmed_clause"]
        elif var.get("conduct_slot") and state == "contradicted":
            mid = slots[var["conduct_slot"]]["contradicted_clause"]
        text = f"{w['if']}, {mid}, {w['then']}"
    for ad in var.get("addenda", []):
        if cel(ad["when"], f):
            text += " " + ad["text"]
    return fill(text, v)
