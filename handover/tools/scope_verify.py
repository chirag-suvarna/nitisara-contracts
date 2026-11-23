"""Verifier for the confirmation card (reference implementation, pure, no I/O).

The model proposes; this code decides. A card is shown to the user only if verify() returns ok.
Hard rules (any failure rejects the card):
  V1  every deliverable and exclusion quotes the user: src is a verbatim piece of a user message
  V2  the numbers in the formal wording are the numbers in the quote, no more and no fewer
  V3  the frequency words in the formal wording are those in the quote (monthly, daily, 24x7, shifts ...)
  V4  no liability, payment or termination wording in Part A
  V5  every number-valued slot is a number the user gave (or a plain conversion of one)
Soft rule (shown to the user on the card as "not included, add it?"):
  W1  a number the user gave that no deliverable, exclusion or slot accounts for
What code cannot catch: a noun added inside a line whose numbers and frequency still match.
That is why the card shows each line beside the user's own words, and the user ticks it.
"""
import re
from collections import Counter

ONES = {"zero":0,"one":1,"two":2,"three":3,"four":4,"five":5,"six":6,"seven":7,"eight":8,"nine":9,"ten":10,"eleven":11,
        "twelve":12,"thirteen":13,"fourteen":14,"fifteen":15,"sixteen":16,"seventeen":17,"eighteen":18,"nineteen":19,
        "twenty":20,"thirty":30,"forty":40,"fifty":50,"sixty":60,"seventy":70,"eighty":80,"ninety":90}
# Hindi and Marathi number words. Several are also ordinary words ("do", "char", "sat"), so they are
# read as numbers only on the lenient side (see numbers()).
DESI = {"ek":1,"do":2,"don":2,"teen":3,"tin":3,"char":4,"chaar":4,"paanch":5,"panch":5,"pach":5,"chhe":6,"che":6,"saha":6,
        "saat":7,"sat":7,"aath":8,"nau":9,"das":10,"daha":10,"barah":12,"bara":12,"pandrah":15,"bees":20,"vis":20,"pachas":50}
MULT = {"k":1e3,"thousand":1e3,"hazar":1e3,"hazaar":1e3,"hajar":1e3,"l":1e5,"lakh":1e5,"lac":1e5,"lakhs":1e5,"cr":1e7,"crore":1e7}
FREQ = [("24x7", r"24\s?[x/*]\s?7|round the clock|twenty[- ]four hours"),
        ("monthly", r"\b(per|a|every|each|har)\s+(month|mnth|mahina|mahine)\b|\bmonthly\b|\bmahina\b|\bmahine\b"),
        ("weekly", r"\b(per|a|every|each)\s+week\b|\bweekly\b|\bhafte\b"),
        ("daily", r"\b(per|a|every|each)\s+day\b|\bdaily\b|\broz\b"),
        ("quarterly", r"\b(per|a|every|each)\s+quarter\b|\bquarterly\b"),
        ("yearly", r"\b(per|a|every|each)\s+year\b|\byearly\b|\bannual(ly)?\b|\bsaal\b"),
        ("shift", r"\bshifts?\b")]
BANNED = re.compile(r"liable|liabilit|indemn|terminat|penalt|warrant|damages", re.I)
NUM_SLOTS = ("fee_amount", "payment_days", "initial_term_months", "termination_notice_days", "milestones_per_year")


def norm(s):
    return re.sub(r"\s+", " ", s.casefold()).strip()


def freq(s):
    t = norm(s)
    return {name for name, rx in FREQ if re.search(rx, t)}


def numbers(s, lenient=False):
    """Multiset of numbers in s. lenient also reads Hindi and Marathi number words."""
    t = re.sub(r"24\s?[x/*]\s?7", " ", norm(s))
    t = re.sub(r"(?<=\d),(?=\d)", "", t)
    out = Counter()
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(k|l|lakhs?|lac|cr|crore|thousand|hazaa?r|hajar)?\b", t):
        v = float(m.group(1)) * MULT.get((m.group(2) or "").rstrip("s") if m.group(2) not in MULT else m.group(2), 1)
        out[round(v, 2)] += 1
    words = re.findall(r"[a-z]+", t)
    table = dict(ONES, **(DESI if lenient else {}))
    i = 0
    while i < len(words):
        w = words[i]
        if w in table:
            v = table[w]
            if w in ONES and v >= 20 and i + 1 < len(words) and words[i + 1] in ONES and ONES[words[i + 1]] < 10:
                v += ONES[words[i + 1]]; i += 1
            if words[i + 1:i + 4] == ["and", "a", "half"]:
                v += 0.5; i += 3
            if i + 1 < len(words) and words[i + 1] in MULT and len(words[i + 1]) > 1:
                v *= MULT[words[i + 1]]; i += 1
            out[round(float(v), 2)] += 1
        i += 1
    return out


def render_part_a(deliverables):
    return "\n".join(f"{i}. The Service Provider shall {d['text'].strip().rstrip('.')}." for i, d in enumerate(deliverables, 1))


def verify(user_messages, card):
    """user_messages: list of the user's own messages. card: the model's tool output (see prompts/intake_card_v2.md)."""
    corpus = norm(" \n ".join(user_messages))
    errors, warnings = [], []
    items = [("deliverable", d) for d in card.get("deliverables", [])] + [("exclusion", d) for d in card.get("exclusions", [])]
    if not card.get("deliverables"):
        errors.append("V1: no deliverables")
    accounted = Counter()
    for kind, d in items:
        src, text = d.get("src", ""), d.get("text", "")
        tag = f"{kind} '{text[:40]}'"
        if len(norm(src)) < 3 or norm(src) not in corpus:
            errors.append(f"V1: {tag}: src is not the user's words"); continue
        strict_src, len_src, n_text = numbers(src), numbers(src, lenient=True), numbers(text)
        if n_text - len_src:
            errors.append(f"V2: {tag}: number not in the user's words: {sorted((n_text - len_src).elements())}")
        if strict_src - n_text:
            errors.append(f"V2: {tag}: number dropped or changed: {sorted((strict_src - n_text).elements())}")
        if freq(text) != freq(src):
            errors.append(f"V3: {tag}: frequency differs: user {sorted(freq(src))}, wording {sorted(freq(text))}")
        if kind == "deliverable" and BANNED.search(text):
            errors.append(f"V4: {tag}: liability, payment or termination wording in Part A")
        accounted += len_src
    given = numbers(corpus, lenient=False)
    slots = card.get("slots", {})
    lenient_all = numbers(corpus, lenient=True)
    for k in NUM_SLOTS:
        if k in slots:
            v = round(float(slots[k]), 2)
            ok = {n for n in lenient_all} | {n * 12 for n in lenient_all} | {n * 30 for n in lenient_all}
            ok |= {round(a / b, 2) for a in lenient_all for b in lenient_all if b and 1 < b <= 52}
            if k == "milestones_per_year" and "half upfront" in corpus: ok.add(2.0)
            if v not in ok:
                errors.append(f"V5: slot {k}={slots[k]} is not a number the user gave")
            for n in given:
                if v in (n, n * 12, n * 30) or any(b and round(n / b, 2) == v for b in given):
                    accounted[n] += 1
    if "uptime_target" in slots and slots["uptime_target"] != "none":
        accounted[round(float(slots["uptime_target"]), 2)] += 1
    for n, c in (given - accounted).items():
        frag = next((m.group(0) for m in re.finditer(r"[^,.;\n]*", corpus) if numbers(m.group(0))[n]), str(n))
        warnings.append(f"W1: not on the card: '{frag.strip()[:60]}'")
    return {"ok": not errors, "errors": errors, "warnings": sorted(set(warnings)),
            "part_a": render_part_a(card.get("deliverables", [])) if not errors else None}


if __name__ == "__main__":
    import json, sys
    fails = 0
    for line in open(sys.argv[1], encoding="utf-8"):
        if not line.strip(): continue
        c = json.loads(line); r = verify(c["messages"], c["card"])
        got = "pass" if r["ok"] else "reject"
        rule_ok = all(any(e.startswith(x) for e in r["errors"] + r["warnings"]) for x in c.get("rules", []))
        good = got == c["expect"] and rule_ok
        fails += not good
        print(("OK  " if good else "FAIL"), c["id"], got, "|", "; ".join(r["errors"] + r["warnings"])[:150])
    print("verifier cases:", "ALL PASS" if not fails else f"{fails} FAILED"); sys.exit(1 if fails else 0)
