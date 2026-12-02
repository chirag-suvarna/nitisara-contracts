"""Write rulepack/manifest.yaml: version, sources with revisions, and a sha256 per file.
The app stores the manifest sha256 with every result (docs/08-audit-and-versioning.md)."""
import hashlib
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parent.parent
PACK = ROOT / "rulepack"
PACK_VERSION = yaml.safe_load((PACK / "values.yaml").read_text())["pack_version"]
files = sorted(str(p.relative_to(PACK)) for p in PACK.rglob("*.yaml") if p.name != "manifest.yaml") + ["sla/template.md"]
man = {
    "pack_version": PACK_VERSION,
    "released_on": "2026-11-07",
    "status": "draft, not for production until signed_off_by is set",
    "content_sources": [
        {"name": "Claude Docs project 58638558-3792-4a8a-b427-327ae83babaf, tab Free SLA draft", "revision": "rev 10"},
        {"name": "same project, tab Free intake (lean)", "revision": "rev 2"},
        {"name": "same project, tab Risk Library v2", "revision": "rev 45 (entries extracted 6 Nov 2026)"},
        {"name": "same project, tab Risk Library v3", "revision": "rev 1"},
        {"name": "tools/trigger_test_reference.py", "revision": "run 3, seeds 20261106 and 20261107"},
    ],
    "files": files,
    "sha256": {f: hashlib.sha256((PACK / f).read_bytes()).hexdigest() for f in files},
    "signed_off_by": None,
}
(PACK / "manifest.yaml").write_text(yaml.safe_dump(man, sort_keys=False, width=200))
print("manifest:", len(files), "files")
