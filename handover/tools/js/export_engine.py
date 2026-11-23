"""Export the risk library and a JS port of tools/engine.py (v3 patch) for the prototype, plus parity data."""
import sys, re, json, yaml, glob, copy
from pathlib import Path
if len(sys.argv)<4: sys.exit("usage: export_engine.py <patched_pack_root> <dir with ledger_run.py> <out_dir>")
PACKROOT, V2TOOLS, OUT = sys.argv[1], sys.argv[2], Path(sys.argv[3]); HERE=Path(__file__).parent
sys.path.insert(0,PACKROOT+'/tools'); import engine
def tojs(expr):
    parts=re.split(r"('[^']*')",expr); out=[]
    s=''.join(p if i%2 else re.sub(r'\b([a-z_][a-z_0-9]*)\b',lambda m:m.group(1) if m.group(1) in('in','true','false') else 'f.'+m.group(1),p) for i,p in enumerate(parts))
    s=re.sub(r"(f\.[a-z_0-9]+) in (\[[^\]]*\])",r"\2.includes(\1)",s)
    assert ' in ' not in s, s
    return s
risks=[]
for fn in sorted(glob.glob(PACKROOT+'/rulepack/risks/RL2-*.yaml')):
    r=yaml.safe_load(open(fn)); vs=[]
    for v in r['variants']:
        assert not v.get('conduct_slot') or 'and' in v['wording'] or 'duty' in v['wording']
        vs.append({'role':v['role'],'group':v['group'],'severity':v['severity'],'tier':v.get('tier'),'rv':v.get('ranking_value'),'title':v['title'],'w':v['wording'],
                   'ad':[{'when':tojs(a['when']),'text':a['text']} for a in v.get('addenda',[])]})
    risks.append({'id':r['id'],'t':tojs(r['trigger']),'v':vs})
c=yaml.safe_load(open(PACKROOT+'/rulepack/values.yaml'))['constants']
js=open(HERE/'engine_port.js').read().replace('/*RISKS*/',json.dumps(risks,ensure_ascii=False)).replace('/*CONST*/',json.dumps(c))
open(OUT/'engine.js','w',encoding='utf-8').write(js)
# parity data: same deals as the ledger
sys.argv=['x',PACKROOT,'2000']; src=open(V2TOOLS+'/ledger_run.py').read(); exec(src[:src.index('# question ->')])
deals=[gen() for _ in range(2000)]+list(PRESETS.values()); out=[]
import random as _r; rr=_r.Random(7)
for a in deals:
    a=copy.deepcopy(a); a['scope_state']=rr.choice(['specific','vague'])
    res=engine.evaluate(a); out.append({'a':a,'ranked':[x['id'] for x in res['ranked']],'free':res['free_three'],'titles':[x['title'] for x in res['ranked']],'texts':[x['text'] for x in res['ranked'] if x['id'] in res['free_three']]})
json.dump(out,open(OUT/'parity.json','w'),ensure_ascii=False); print(len(risks),len(out),len(js))
