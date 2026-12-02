"""Trigger test for Risk Library v2, after the free-draft fixes of 6 Nov 2026.

Runs the live v2 trigger rules against the same 30 synthetic intake profiles
(seed unchanged) and reports how many risks fire per user, which entries never
fire, and which fire for almost everyone (a sign the rule is too broad).

Changes from the first run:
- RL2-08 retired: free draft cl. 4.1 now states fees exclusive of GST, payable
  in addition wherever due.
- RL2-10 retired: free draft cl. 4.6 now gives a right to suspend 7 days after
  notice for an overdue undisputed amount.
- RL2-03 narrowed and downgraded: cl. 7.3 now doubles the cap for clause 5
  breaches instead of removing it, so the rule fires only where liability is
  personal (proprietor or partnership provider).
- credit_exposure now runs to suspension (payment window + 7 days' notice),
  not to the 30-day cure in cl. 6.1.
The profile generator is unchanged, so hit counts are comparable with run 1.

Run 3 (6 Nov 2026, later): the qualification tests were widened (a consequence
that follows from statute or binding judgment now qualifies without a reported
loss, and a step the user can take while the deal runs now counts as a fix).
RL2-24 to RL2-40 were added, and RL2-06 was widened to contributions and injury compensation. Two new profile fields (work_started, kept for comparison only, and sl_uptime)
come from a separate generator, so the original 30 businesses are unchanged.
"""
import random
from collections import Counter

random.seed(20261106)

CATS = ["software", "agency", "consulting", "it_support", "saas",
        "facility", "staffing", "bpo", "logistics"]
CRITICAL_CATS = {"saas", "it_support", "logistics", "bpo"}
LABOUR_CATS = {"facility", "staffing", "bpo", "logistics"}
CREATIVE_TECH = {"software", "agency", "consulting"}


def monthly_fee(p):
    return p["annual_fee"] / 12


def credit_exposure(p):
    if p["billing"] != "arrears":
        a = 0
    elif p["fee_model"] == "milestones":
        a = 12 / p["milestones_per_year"]
    else:
        a = 1
    return monthly_fee(p) * (a + (p["payment_days"] + 7) / 30)


SEV = {}


def rule(rid, sev):
    def deco(fn):
        SEV[rid] = sev
        RULES.append((rid, fn))
        return fn
    return deco


RULES = []


@rule("RL2-01 unregistered firm", "Critical")
def r1(p):
    return p["user_entity"] == "partnership" and p["firm_registered"] != "yes"


@rule("RL2-02 customer not owner", "Critical")
def r2(p):
    return p["role"] == "C" and p["category"] in CREATIVE_TECH


@rule("RL2-03 limits are personal limits", "Serious")
def r3(p):
    return p["role"] == "P" and p["user_entity"] in {"prop", "partnership"}


@rule("RL2-04 vendor breach on you", "Critical")
def r4(p):
    return p["role"] == "C" and p["personal_data"] == "yes"


@rule("RL2-05 sensitive or cross-border data", "Critical")
def r5(p):
    return p["personal_data"] == "yes" and (p["sensitive"] or p["abroad"])


@rule("RL2-06 principal employer wages", "Critical")
def r6(p):
    return p["role"] == "C" and p["onsite"] and p["category"] in LABOUR_CATS


@rule("RL2-07 security agency licence", "Critical")
def r7(p):
    return p["category"] == "facility" and p["guards"]


@rule("RL2-09 bank guarantee", "Critical")
def r9(p):
    return p["role"] == "P" and p["security_asked"]


@rule("RL2-11 MSME protection", "Serious")
def r11(p):
    return p["role"] == "P" and p["provider_msme"] in {"no", "notsure"}


@rule("RL2-12 vendor MSME overrides", "Serious")
def r12(p):
    return p["role"] == "C" and p["provider_msme"] == "yes"


@rule("RL2-13 extra work unpaid", "Serious")
def r13(p):
    return p["role"] == "P" and (p["scope_short"] or p["fee_model"] == "milestones")


@rule("RL2-14 group company", "Serious")
def r14(p):
    return p["group"]


@rule("RL2-15 freelancer chain of title", "Serious")
def r15(p):
    return p["role"] == "P" and p["subs"] and p["category"] in CREATIVE_TECH


@rule("RL2-16 thin remedies", "Serious")
def r16(p):
    return p["role"] == "C" and (p["category"] in CRITICAL_CATS or p["annual_fee"] >= 6e5)


@rule("RL2-17 core activity", "Serious")
def r17(p):
    return p["role"] == "C" and p["category"] in {"staffing", "bpo"} and p["core"]


@rule("RL2-18 staff poaching", "Serious")
def r18(p):
    return (p["role"] == "P" and p["category"] in {"software", "it_support", "bpo", "staffing", "consulting"}
            and (p["onsite"] or p["term"] >= 6))


@rule("RL2-19 WhatsApp proof", "Serious")
def r19(p):
    return p["chat_only"]


@rule("RL2-20 notice strands costs", "Serious")
def r20(p):
    return p["role"] == "P" and p["notice"] <= 30 and p["term"] >= 12


@rule("RL2-21 other side's city", "Serious")
def r21(p):
    return not p["court_home"]


@rule("RL2-22 arbitration in their paper", "Serious")
def r22(p):
    return p["their_arbitration"]


@rule("RL2-23 customer insolvency", "Notable")
def r23(p):
    return (p["role"] == "P" and p["customer_company"] and p["billing"] == "arrears"
            and credit_exposure(p) >= 2e5)


IT_CATS = {"saas", "it_support", "software"}
COMPANY = {"pvt", "llp"}


@rule("RL2-24 TDS default", "Serious")
def r24(p):
    return p["role"] == "C" and p["user_entity"] in {"pvt", "llp", "partnership"} and p["annual_fee"] >= 1e5


@rule("RL2-25 GST registration duty", "Serious")
def r25(p):
    return p["role"] == "P" and not p["provider_gst"] and p["annual_fee"] >= 15e5


@rule("RL2-26 GST credit after 180 days", "Notable")
def r26(p):
    return p["role"] == "C" and p["user_entity"] in COMPANY


@rule("RL2-27 MSME-1 reporting", "Notable")
def r27(p):
    return p["role"] == "C" and p["user_entity"] == "pvt" and p["provider_msme"] == "yes"


@rule("RL2-28 CERT-In six hours", "Serious")
def r28(p):
    return p["user_entity"] in COMPANY and (p["category"] in IT_CATS or p["personal_data"] == "yes")


@rule("RL2-29 invoices time-barred", "Notable")
def r29(p):
    return p["role"] == "P"


@rule("RL2-30 pre-suit mediation", "Notable")
def r30(p):
    return p["annual_fee"] >= 3e5


@rule("RL2-31 cap is revenue not profit", "Notable")
def r31(p):
    return p["role"] == "P" and p["user_entity"] in COMPANY


@rule("RL2-32 no indemnity", "Serious")
def r32(p):
    return p["role"] == "C" and (p["category"] in {"software", "agency", "consulting", "saas"} or p["onsite"])


@rule("RL2-33 data return and handover", "Serious")
def r33(p):
    return p["role"] == "C" and p["category"] in {"saas", "it_support", "bpo", "software"}


@rule("RL2-34 work can be passed on", "Notable")
def r34(p):
    return p["role"] == "C" and p["category"] in {"software", "agency", "consulting", "it_support", "bpo", "saas"}


@rule("RL2-35 fixed fee, rising costs", "Notable")
def r35(p):
    return p["role"] == "P" and (p["category"] in LABOUR_CATS or p["term"] >= 24)


@rule("RL2-36 proving a missed level", "Notable")
def r36(p):
    return p["role"] == "C" and (p["sl_uptime"] or p["category"] in CRITICAL_CATS)


@rule("RL2-37 confidentiality ends", "Notable")
def r37(p):
    return p["category"] in {"software", "saas", "consulting"}


@rule("RL2-38 borrowed material or code", "Serious")
def r38(p):
    return p["category"] in {"agency", "software"}


@rule("RL2-39 ad claims", "Serious")
def r39(p):
    return p["category"] == "agency"


@rule("RL2-40 carrier liability cap", "Serious")
def r40(p):
    return p["role"] == "C" and p["category"] == "logistics"


def profile(i):
    role = random.choice(["P", "P", "P", "C", "C"])  # ad funnel skews to providers
    cat = random.choice(CATS)
    small = random.random() < 0.55
    annual = random.choice([1.8e5, 3.6e5, 6e5, 9e5] if small else [12e5, 18e5, 30e5, 60e5])
    user_entity = random.choices(["prop", "partnership", "pvt", "llp"], [0.35, 0.15, 0.4, 0.1])[0]
    provider_entity = user_entity if role == "P" else random.choice(["prop", "pvt", "pvt", "llp"])
    personal = random.choices(["no", "contact", "yes"], [0.4, 0.3, 0.3])[0]
    if cat in {"saas", "bpo"}:
        personal = random.choice(["yes", "yes", "contact"])
    profile = {
        "id": i, "role": role, "category": cat, "annual_fee": annual,
        "user_entity": user_entity,
        "firm_registered": random.choice(["yes", "no", "notsure"]),
        "billing": random.choices(["arrears", "advance"], [0.75, 0.25])[0],
        "payment_days": random.choice([7, 15, 30, 30, 45]),
        "provider_msme": random.choices(["yes", "no", "notsure"], [0.35, 0.35, 0.3])[0],
        "personal_data": personal,
        "sensitive": random.random() < 0.15,
        "abroad": random.random() < 0.1,
        "onsite": cat in LABOUR_CATS and random.random() < 0.8 or random.random() < 0.15,
        "guards": cat == "facility" and random.random() < 0.4,
        "provider_gst": provider_entity in {"pvt", "llp"} or random.random() < 0.5,
        "security_asked": random.random() < 0.1,
        "scope_short": random.random() < 0.35,
        "fee_model": random.choices(["fixed", "milestones", "unit"], [0.6, 0.25, 0.15])[0],
        "group": random.random() < 0.12,
        "subs": random.random() < 0.3,
        "core": random.random() < 0.4,
        "term": random.choice([3, 6, 12, 12, 24]),
        "notice": random.choice([15, 30, 30, 60, 90]),
        "chat_only": random.random() < 0.2,
        "court_home": random.random() < 0.7,
        "their_arbitration": random.random() < 0.15,
        "customer_company": random.random() < 0.7,
    }
    if profile["fee_model"] == "milestones":
        # Synthetic parity profiles state one milestone per year unless a scenario says otherwise.
        profile["milestones_per_year"] = 1
    return profile


profiles = [profile(i) for i in range(1, 31)]
rng2 = random.Random(20261107)
for p in profiles:
    p["work_started"] = rng2.random() < 0.25
    p["sl_uptime"] = p["category"] in {"saas", "it_support"} and rng2.random() < 0.6
counts, hits = [], Counter()
order = {"Critical": 0, "Serious": 1, "Notable": 2}
for p in profiles:
    fired = [rid for rid, fn in RULES if fn(p)]
    for rid in fired:
        hits[rid] += 1
    counts.append(len(fired))
    fired.sort(key=lambda r: order[SEV[r]])
    print(f"#{p['id']:02d} {p['role']} {p['category']:<10} {p['user_entity']:<11} fee {p['annual_fee']/1e5:>4.1f}L -> {len(fired)}: {', '.join(r.split(' ')[0] for r in fired)}")

print()
print("Fires per user: min", min(counts), "median", sorted(counts)[len(counts)//2], "max", max(counts),
      "mean", round(sum(counts)/len(counts), 1))
print("Users within 3 to 7:", sum(3 <= c <= 7 for c in counts), "of", len(counts))
print("Users within 8 to 12:", sum(8 <= c <= 12 for c in counts), "of", len(counts))
print()
print("Hit rate by entry:")
for rid, _ in RULES:
    print(f"  {rid:<38} {hits[rid]:>2}/30  {SEV[rid]}")

print()
print("Profiles below 3:", [p["id"] for p, c in zip(profiles, counts) if c < 3])
print("Users seeing 3 or more (free screen shows 3):", sum(c >= 3 for c in counts), "of", len(counts))
