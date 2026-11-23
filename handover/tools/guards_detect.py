"""D-12: decide from the work blank alone whether guards or security personnel are deployed.
Deterministic. Biased toward silence: RL2-07 asserts something about the deal, so a wrong "yes" is worse than a miss.
detect(text) -> {"state": "yes" | "no" | "not_established", "evidence": "<the user's words>", "pending_term": bool}
Reads ONLY the work description. Never pass the exclusions blank to it."""
import re, sys, json
# Approved by decision D-12 (17 Nov 2026).
APPROVED = [r"security\s+guards?", r"security\s+personnel", r"guards?"]
# PENDING ADVOCATE APPROVAL. Matched and reported, but they do not set guards until moved to APPROVED.
PENDING = [r"security\s+staff", r"security\s+officers?", r"security\s+supervisors?", r"watchm[ae]n", r"chowkidars?", r"bouncers?", r"gunm[ae]n", r"marshals?"]
NOT_A_GUARD_AFTER = {"rail", "rails", "room", "house", "band", "dog", "dogs"}          # "guard room", "guard rails"
NEG_BEFORE = {"no", "not", "without", "excluding", "excludes", "exclude", "except", "minus", "sans", "bina", "nahi", "nahin"}
BREAK = {"but", "and", "plus", "with", "also", "aur"}                                   # a negation does not carry across these
NEG_AFTER = re.compile(r"^\s*(?:(?:is|are|will be)\s+)?(?:not\s+(?:included|required|needed|part|provided|deployed)|excluded|nahi|nahin)\b", re.I)
def _mentions(text, pats):
    out = []
    for p in pats:
        for m in re.finditer(r"(?<![a-z])" + p + r"(?![a-z])", text, re.I):
            nxt = re.match(r"\s*([a-z]+)", text[m.end():], re.I)
            if nxt and nxt.group(1).lower() in NOT_A_GUARD_AFTER: continue
            if not any(m.start() >= s and m.end() <= e for s, e, _ in out): out.append((m.start(), m.end(), m.group(0)))
    return sorted(out)
def _negated(text, s, e):
    if NEG_AFTER.match(text[e:]): return True
    clause = re.split(r"[.;,\n]", text[:s])[-1]
    toks = re.findall(r"[a-z']+", clause.lower())
    for i in range(len(toks) - 1, -1, -1):                      # walk back to the nearest clause breaker
        if toks[i] in BREAK: toks = toks[i + 1:]; break
    toks = toks[-5:]
    return any(t in NEG_BEFORE or t in ("don't", "dont", "won't", "wont") for t in toks)
def detect(text):
    text = text or ""
    ms = _mentions(text, sorted(APPROVED, key=len, reverse=True))
    pos = [m for m in ms if not _negated(text, m[0], m[1])]
    if pos:
        s = max(0, text.rfind(" ", 0, max(0, pos[0][0] - 25)) + 1); e = min(len(text), pos[0][1] + 15)
        return {"state": "yes", "evidence": text[s:e].strip(), "pending_term": False}
    if ms: return {"state": "no", "evidence": text[max(0, ms[0][0] - 30):ms[0][1] + 20].strip(), "pending_term": False}
    pend = [m for m in _mentions(text, PENDING) if not _negated(text, m[0], m[1])]
    return {"state": "not_established", "evidence": pend[0][2] if pend else "", "pending_term": bool(pend)}
if __name__ == "__main__":
    bad = 0; rows = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8") if l.strip()]
    for c in rows:
        r = detect(c["text"]); ok = r["state"] == c["expect"] and r["pending_term"] == c.get("pending", False)
        bad += not ok; print("PASS" if ok else "FAIL", c["id"], r["state"], "|", r["evidence"])
    print(f"{len(rows) - bad} of {len(rows)} pass"); sys.exit(1 if bad else 0)
