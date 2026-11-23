"""D-11: is the scope specific or vague? Code decides, from the deliverables the model extracted
(each with the user's exact words in src). The model never labels the scope.
classify(deliverables, fee_unit, category) -> {"state": "specific" | "vague", "reasons": [...]}
A line is concrete if its src names something other than generic service words.
A line is measurable if its src has a number, a frequency, or a head count.
Quantity and frequency are not required where they do not apply: milestone deals and software access."""
import re, sys, json
GENERIC = set("""service services work works job jobs task tasks support solutions solution marketing digital management maintenance consulting
consultancy consultation development help assistance activities activity operations requirement requirements needs need general various related
business professional end complete full all any etc other others misc miscellaneous things stuff whatever required needed basis regular ongoing
day provide providing provided give giving do doing handle handling manage managing look looking after take care deliver delivering their our
software cloud subscription system systems platform project your the for and with per as of to in on at a an we will they them us it is are be this that from by or kaam sab""".split())
NUMWORD = set("one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred dozen ek do teen char paanch das".split())
FREQ = re.compile(r"\b(daily|weekly|monthly|quarterly|yearly|annually|fortnightly|every|each|per\s+(?:day|week|month|quarter|year|shift)|a\s+(?:day|week|month|year)|twice|thrice|once|24\s*[x/]\s*7|round the clock|shifts?|hours?|hrs|roz|har\s+\w+)\b", re.I)
NO_MEASURE_NEEDED_CATEGORIES = {"saas"}
def line_flags(d):
    src = d.get("src", ""); toks = re.findall(r"[a-zA-Z][a-zA-Z0-9+#.-]*", src.lower())
    concrete = any(t not in GENERIC and len(t) > 2 for t in toks)
    measurable = bool(re.search(r"\d", src)) or any(t in NUMWORD for t in toks) or bool(FREQ.search(src)) or bool(d.get("people_count"))
    return concrete, measurable
def classify(deliverables, fee_unit="month", category=None):
    if not deliverables: return {"state": "vague", "reasons": ["no deliverable identified"]}
    reasons = []; flags = [line_flags(d) for d in deliverables]
    for d, (c, m) in zip(deliverables, flags):
        if not c: reasons.append(f'no concrete deliverable in "{d.get("src","")}"')
    one_off = fee_unit == "milestone" or category in NO_MEASURE_NEEDED_CATEGORIES
    if not one_off and sum(m for _, m in flags) * 2 < len(flags): reasons.append("fewer than half the lines say how many or how often")
    return {"state": "vague" if reasons else "specific", "reasons": reasons}
def split_plain(text):
    """No-model fallback: treat each comma, 'and' or 'plus' part of the user's sentence as one line."""
    out = []
    for p in re.split(r",|;|\band\b|\bplus\b|\n", text or ""):
        p = p.strip()
        if not p: continue
        if out and line_flags({"src": p}) == (False, True): out[-1]["src"] += ", " + p      # "9 to 9" belongs to the line before it
        else: out.append({"src": p})
    return out
if __name__ == "__main__":
    bad = 0; rows = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8") if l.strip()]
    for c in rows:
        r = classify(c.get("deliverables") or split_plain(c["text"]), c.get("fee_unit", "month"), c.get("category"))
        ok = r["state"] == c["expect"]; bad += not ok
        print("PASS" if ok else "FAIL", c["id"], r["state"], "| expected", c["expect"], "|", c["text"][:70], "|", "; ".join(r["reasons"]))
    print(f"{len(rows) - bad} of {len(rows)} agree with the draft labels"); sys.exit(1 if bad else 0)
