"""Split the free SLA template into clause records and link each clause to the risks that rely on it.

Input:  src/free_sla_draft.md (Claude Docs tab "Free SLA draft", rev 10)
Output: rulepack/sla/template.md   the client copy only (team note stripped), escapes removed
        rulepack/sla/clauses.yaml  one record per numbered clause and schedule part
"""
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
pack_version = yaml.safe_load((ROOT / "rulepack" / "values.yaml").read_text())["pack_version"]
raw = (ROOT / "src" / "free_sla_draft.md").read_text()
client = raw[raw.index("> **Free draft prepared"):]
client = client.replace("\\_", "_").replace("\\*", "*")
(ROOT / "rulepack" / "sla" / "template.md").write_text(client)

risk_refs = {}
for f in sorted((ROOT / "rulepack" / "risks").glob("*.yaml")):
    r = yaml.safe_load(f.read_text())
    blob = yaml.safe_dump(r, allow_unicode=True)
    for m in re.finditer(r"cl\. ?(\d+(?:\.\d+)?)(?:,? and (\d+(?:\.\d+)?))?", blob):
        for c in filter(None, m.groups()):
            risk_refs.setdefault(c, set()).add(r["id"])

clauses = []
section = None
for line in client.splitlines():
    h = re.match(r"### (\d+)\. (.+)", line)
    if h:
        section = (h.group(1), h.group(2))
        continue
    if line.startswith("### "):
        section = (None, line[4:].strip())
        continue
    m = re.match(r"(\d+\.\d+) (.+)", line)
    if not m and section and section[0] == "2" and line.startswith("This Agreement starts"):
        m = re.match(r"()(.+)", line)
    if m and section and section[0]:
        cid, text = m.group(1) or section[0], m.group(2)
        conds = re.findall(r"`\[IF ([^\]]+)\]`", text)
        clauses.append({
            "id": cid,
            "heading": section[1],
            "text": text,
            "placeholders": sorted(set(re.findall(r"\{\{(\w+)\}\}", text))),
            "conditions": conds,
            "has_else": "`[ELSE]`" in text,
            "risks_relying_on_it": sorted(risk_refs.get(cid, set()) | risk_refs.get(cid.split(".")[0], set())),
        })
for part in ("Part A: Services", "Part B: Service levels", "Part C: Fees"):
    seg = client.split(f"**{part}**")[1].split("**Part")[0].split("### Signatures")[0].strip()
    clauses.append({"id": "Sch-" + part[5], "heading": "Schedule " + part, "text": seg,
                    "placeholders": sorted(set(re.findall(r"\{\{(\w+)\}\}", seg))),
                    "conditions": re.findall(r"`\[IF ([^\]]+)\]`", seg), "has_else": False, "risks_relying_on_it": []})

out = {"pack_version": pack_version, "source": "Claude Docs tab 'Free SLA draft' rev 10",
       "conditional_syntax": "`[IF expr]` text `[ELSE]` text `[END IF]`; expr is a derived-fact name or 'name = Value'",
       "clauses": clauses}
(ROOT / "rulepack" / "sla" / "clauses.yaml").write_text(yaml.safe_dump(out, sort_keys=False, allow_unicode=True, width=200))
all_ph = sorted(set(re.findall(r"\{\{(\w+)\}\}", client)))
print(len(clauses), "clauses;", "template placeholders:", ", ".join(all_ph))
