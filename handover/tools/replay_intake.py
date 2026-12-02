"""Replay an intake definition for a deal and count what the user is asked.
Usage: python3 replay_intake.py <pack_root> <v1_intake.yaml> <v2_intake.yaml>
v1 is replayed in the no-LLM fallback order of docs/04 section 8. v2 is replayed assuming the
opening message settles only the five required slots (the worst case that needs no follow-up)."""
import sys, re, json, yaml
from pathlib import Path
PACK=Path(sys.argv[1]); sys.path.insert(0,str(PACK/'tools')); import engine
src=(PACK/'tools'/'check_fixtures.py').read_text(); ns={}; exec(re.search(r'PRESETS = \{.*?\n\}\n',src,re.S).group(0),ns); PRESETS=ns['PRESETS']
class A(dict):
    __getattr__=lambda s,k:s.get(k)
REG=re.compile(r'\b(bank|nbfc|finance|insurance|assurance|government|govt|municipal|corporation of|telecom|securities|broking|inc|gmbh|pte)\b',re.I)
def annual_fee_value(x):
    unit=x.get('fee_unit') or 'month'
    if unit=='milestone':
        count=x.get('milestones_per_year')
        if type(count) is not int or not 1<=count<=52:
            raise ValueError('milestones_per_year must be an integer from 1 to 52 for milestone fees')
        return x['fee_amount']*count
    return x['fee_amount']*{'month':12,'year':1}[unit]
def cond(expr,a,known=()):
    e=expr.replace('&&',' and ').replace('||',' or '); e=re.sub(r'!(?!=)',' not ',e).strip().replace('true','True')
    env={'a':A(a),'has_company_word':lambda n:engine.entity_from_name(n or '') is not None,
         'annual_fee_value':annual_fee_value,
         'known':lambda k:k in known,'name_suggests_regulated':lambda x:bool(REG.search(x['other_name']+' '+x['user_name']))}
    return bool(eval(e,{'__builtins__':{}},env))
def conduct_candidates(a,slots_file):
    res=engine.evaluate(a); seen=[]
    for x in res['ranked']:
        if x['slot'] and x['slot'] not in seen: seen.append(x['slot'])
    return seen
def v1(a,d):
    deal=[s['id'] for s in d['deal_slots'] if cond(s.get('ask_when','true'),a)]
    probes=[p['id'] for p in d['probes'] if cond(p['ask_when'],a)]
    c=conduct_candidates(a,None)[:d['conduct_questions']['max_per_chat']]
    return dict(prechat_fields=4,deal_questions=deal,probes=probes,conduct=c,scope_confirm=1,
                answers_after_prechat=len(deal)+len(probes)+len(c)+1)
def v2(a,d):
    known={'service_description','category','fee_amount','fee_unit','user_city'}
    fu=[f['slot'] for f in d['followups'] if f['slot'] not in known and cond(f.get('ask_when','false'),a,known)]
    rows=[p for p in d['probes'] if p['stage']=='quick_taps' and cond(p['ask_when'],a,known)]
    inline=[p['id'] for p in rows if p.get('inline_after')]
    main=sorted([p for p in rows if not p.get('inline_after')],key=lambda p:(not p.get('required',False),p['priority']))
    fit=[p['id'] for p in main[:d['quick_taps']['max_rows']]]; over=[p['id'] for p in main[d['quick_taps']['max_rows']:]]
    pend=[s['id'] for s in d['deal_slots'] if s.get('source')=='card' and 'PENDING' in s.get('note','') and cond(s.get('show_when','true'),a)]
    later=[p['id'] for p in d['probes'] if p['stage']=='after_result' and cond(p['ask_when'],a,known)]+over
    return dict(prechat_fields=4,opener=1,followups=fu,quick_tap_rows=fit+inline,card_tick=1,card_rows_pending_decisions=pend,
                answers_after_prechat_now=1+len(fu)+len(fit)+len(inline)+1+len(pend),
                answers_after_prechat_once_D1_D2_decided=1+len(fu)+len(fit)+len(inline)+1,
                screens_after_prechat=1+(1 if fu else 0)+(1 if fit else 0)+1,
                optional_after_result=later)
if __name__=="__main__" and len(sys.argv)>3:
    d1=yaml.safe_load(open(sys.argv[2])); d2=yaml.safe_load(open(sys.argv[3]))
    for name,a in PRESETS.items():
        r1=v1(a,d1); r2=v2(a,d2)
        print(f"\n== {name} ({a['role']}) ==")
        print(' v1 deal questions',len(r1['deal_questions']),'| probes',r1['probes'],'| conduct',len(r1['conduct']),'| scope 1 | TOTAL after pre-chat',r1['answers_after_prechat'])
        print(' v2',json.dumps(r2))
