"""Question ledger: flip each intake answer over a generated deal set and record what changes.
Reference engine: tools/engine.py (unchanged). Seed fixed, so the run repeats exactly.
Usage: python3 ledger_run.py <pack_root> <number_of_generated_deals>
Triggers are evaluated by a fast path that is first checked against CEL on 303 deals."""
import sys, json, random, copy, time, yaml
from pathlib import Path
PACK=Path(sys.argv[1]); N=int(sys.argv[2]); sys.path.insert(0,str(PACK/'tools'))
import engine
_pack=engine.load_pack(); engine.load_pack=lambda:_pack
_c=_pack[2]['constants']; _cv=engine.compute_values; engine.compute_values=lambda f,constants=None:_cv(f,_c)
import celpy, re
_cel=engine.cel
def _py(expr):
    e=expr.replace('&&',' and ').replace('||',' or ')
    e=re.sub(r'!(?!=)',' not ',e)
    return compile(e.strip(),'<trigger>','eval')
_pc={}
FAST=True
def cel(expr,facts):
    if not FAST: return _cel(expr,facts)
    if expr not in _pc: _pc[expr]=_py(expr)
    return bool(eval(_pc[expr],{'__builtins__':{}},facts))
engine.cel=cel
_src=(PACK/'tools'/'check_fixtures.py').read_text(); _ns={}; exec(re.search(r'PRESETS = \{.*?\n\}\n',_src,re.S).group(0),_ns); PRESETS=_ns['PRESETS']
R=random.Random(20261116)
CATS=['it_support','saas','software','bpo','facility','logistics','agency','consulting','staffing']
ONSITE={'facility':.95,'staffing':.9,'bpo':.3,'logistics':.3}
PD={'it_support':.4,'saas':.6,'software':.5,'bpo':.8,'staffing':.5,'consulting':.2,'agency':.2}
def w(pairs): 
    r=R.random(); s=0
    for v,p in pairs:
        s+=p
        if r<s: return v
    return pairs[-1][0]
def gen():
    a={}; a['role']=w([('provider',.65),('customer',.35)]); a['category']=R.choice(CATS)
    ue=w([('proprietorship',.45),('partnership',.15),('company',.30),('llp',.10)])
    a['user_name']={'company':'Asha Works Pvt Ltd','llp':'Asha Works LLP'}.get(ue,'Asha Works'); 
    if ue in('proprietorship','partnership'): a['user_entity_answer']=ue
    if ue=='partnership': a['firm_registered']=w([('yes',.4),('no',.35),('not_sure',.25)])
    a['other_name']='Borivali Traders Private Limited' if R.random()<.6 else 'Borivali Traders'
    a['email']='x@example.in'
    a['service_description']='x'*(R.choice([120,200,280]) if R.random()<.6 else 420)
    a['fee_unit']=w([('month',.8),('year',.08),('milestone',.12)])
    m=R.choice([25000,45000,75000,120000,200000,350000,600000,900000])
    a['fee_amount']={'month':m,'year':m*12,'milestone':m*3}[a['fee_unit']]
    if a['fee_unit']=='milestone': a['milestones_per_year']=R.choice([1,2,3,4,6,12,52])
    a['initial_term_months']=w([(6,.15),(12,.55),(24,.2),(36,.1)])
    a['termination_notice_days']=w([(15,.05),(30,.35),(60,.45),(90,.15)])
    a['payment_days']=w([(15,.15),(30,.5),(45,.2),(60,.15)])
    a['billing_frequency']=w([('monthly',.85),('quarterly',.15)]); a['billing_timing']=w([('after_period',.75),('in_advance',.25)])
    a['provider_msme']=w([('yes',.35),('no',.35),('not_sure',.30)])
    a['their_paper']=w([('no',.55),('yes_arbitration',.15),('yes_no_arbitration',.2),('not_sure',.1)])
    a['customer_type']='none'
    a['personal_data']=w([('yes',PD.get(a['category'],0)),('contact_only',.3),('no',1)])
    if a['personal_data']=='yes': a['sensitive_categories']=w([(['none'],.5),(['health'],.15),(['bank_card'],.15),(['children'],.08),(['abroad'],.07),(['health','abroad'],.05)])
    a['security_asked']=R.random()<(.25 if a['category'] in('facility','staffing','logistics') else .08)
    a['group_answer']=w([('no',.88),('pay',.07),('receive_direct',.05)])
    a['guards']=a['category']=='facility' and R.random()<.5
    a['subcontractors']=R.random()<.45; a['core_activity']=R.random()<.5
    a['provider_gst_registered']=R.random()<.8
    a['onsite']=R.random()<ONSITE.get(a['category'],.1)
    a['support_channels']=w([('whatsapp_only',.3),('email_phone',.5),('email_portal',.2)])
    a['user_city']='Pune'; a['court_city']='Pune' if R.random()<.75 else 'Bengaluru'
    if a['category'] in('saas','it_support','software'): a['uptime_target']=w([('none',.6),('99.5',.2),('99.9',.2)])
    return a
co=lambda n:engine.entity_from_name(n) is not None
def ann(a):
    unit=a['fee_unit']
    if unit=='milestone':
        count=a.get('milestones_per_year')
        if type(count) is not int or not 1<=count<=52:
            raise ValueError('milestones_per_year must be an integer from 1 to 52 for milestone fees')
        return a['fee_amount']*count
    return a['fee_amount']*{'month':12,'year':1}[unit]
# question -> (applies(a), field, alternatives, unknown default)
Q={
 'role':(lambda a:True,'role',['provider','customer'],None),
 'P1 entity type':(lambda a:not co(a['user_name']),'user_entity_answer',['proprietorship','partnership','trust_society'],'proprietorship'),
 'P2 firm registered':(lambda a:a.get('user_entity_answer')=='partnership','firm_registered',['yes','no','not_sure'],'not_sure'),
 'P3 Udyam (provider)':(lambda a:a['role']=='provider','provider_msme',['yes','no','not_sure'],'not_sure'),
 'P3 Udyam (customer)':(lambda a:a['role']=='customer','provider_msme',['yes','no','not_sure'],'not_sure'),
 'P4 their paper':(lambda a:True,'their_paper',['no','yes_arbitration','yes_no_arbitration','not_sure'],'no'),
 'P6 sensitive data':(lambda a:a.get('personal_data')=='yes','sensitive_categories',[['none'],['health'],['children'],['abroad']],['none']),
 'P7 deposit or guarantee':(lambda a:a['role']=='provider','security_asked',[True,False],False),
 'P8 group companies':(lambda a:co(a['user_name']) or co(a['other_name']),'group_answer',['no','pay','receive_direct'],'no'),
 'P9a guards':(lambda a:a['category']=='facility','guards',[True,False],False),
 'P9b freelancers':(lambda a:a['role']=='provider' and a['category'] in('software','agency','consulting'),'subcontractors',[True,False],False),
 'P9c core work':(lambda a:a['role']=='customer' and a['category'] in('staffing','bpo'),'core_activity',[True,False],False),
 'P10 GST':(lambda a:a['role']=='provider' and ann(a)>=1500000,'provider_gst_registered',[True,False],True),
 'category':(lambda a:True,'category',CATS,None),
 'fee_amount':(lambda a:True,'fee_amount','x0.5,x2',None),
 'fee_unit':(lambda a:True,'fee_unit',['month','year','milestone'],'month'),
 'milestones_per_year':(lambda a:a['fee_unit']=='milestone','milestones_per_year',[1,2,3,4,6,12,52],None),
 'initial_term_months':(lambda a:True,'initial_term_months',[6,12,24,36],12),
 'termination_notice_days':(lambda a:True,'termination_notice_days',[15,30,60,90],60),
 'payment_days':(lambda a:True,'payment_days',[15,30,45,60],30),
 'billing_frequency':(lambda a:True,'billing_frequency',['monthly','quarterly'],'monthly'),
 'billing_timing':(lambda a:True,'billing_timing',['after_period','in_advance'],'after_period'),
 'uptime_target':(lambda a:a['category'] in('saas','it_support','software'),'uptime_target',['none','99.5','99.9'],'none'),
 'support_channels':(lambda a:True,'support_channels',['email_phone','email_portal','whatsapp_only'],'email_phone'),
 'onsite (provider)':(lambda a:a['role']=='provider' and a['category'] in('facility','staffing','bpo','logistics'),'onsite',[True,False],False),
 'onsite (customer)':(lambda a:a['role']=='customer' and a['category'] in('facility','staffing','bpo','logistics'),'onsite',[True,False],False),
 'personal_data (provider)':(lambda a:a['role']=='provider' and a['category'] in PD,'personal_data',['no','contact_only','yes'],'no'),
 'personal_data (customer)':(lambda a:a['role']=='customer' and a['category'] in PD,'personal_data',['no','contact_only','yes'],'no'),
 'court_city':(lambda a:True,'court_city',['Pune','Bengaluru'],'Pune'),
 'service_description length':(lambda a:True,'service_description',['x'*100,'x'*420],None),
}
def ev(a,sl=None):
    r=engine.evaluate(a,sl); return (tuple(r['free_three']), frozenset(x['id'] for x in r['ranked']), tuple((x['id'],x['title'],x['text']) for x in r['ranked']), r)
deals=[gen() for _ in range(N)]
deals+=list(PRESETS.values())
slots=_pack[1]; t=time.time(); rows=[]
bad=0
for a in deals[:300]+deals[-3:]:
    f=engine.derive(a)
    for r in _pack[0]:
        if _cel(r['trigger'],f)!=cel(r['trigger'],f): bad+=1
print('fast-path parity with CEL on',303,'deals x 38 triggers: mismatches',bad)
for q,(app,field,alts,dflt) in Q.items():
    n=f3=fired=text=d3=dfired=0; which=set()
    for a in deals:
        if not app(a): continue
        n+=1; base=ev(a); c3=cf=ct=False
        vals=[a['fee_amount']*.5,a['fee_amount']*2] if alts=='x0.5,x2' else alts
        for v in vals:
            if a.get(field)==v: continue
            b=copy.deepcopy(a); b[field]=v
            if field=='fee_unit' and v=='milestone' and 'milestones_per_year' not in b:
                b['milestones_per_year']=3
            if field=='personal_data' and v!='yes': b.pop('sensitive_categories',None)
            e=ev(b); c3|=e[0]!=base[0]; cf|=e[1]!=base[1]; ct|=e[2]!=base[2]; which|=(e[1]^base[1])
        f3+=c3; fired+=cf; text+=ct
        if dflt is not None:
            b=copy.deepcopy(a); b[field]=dflt; e=ev(b); d3+=e[0]!=base[0]; dfired+=e[1]!=base[1]
    rows.append(dict(q=q,n=n,free3=f3,fired=fired,text=text,unk_free3=d3 if dflt is not None else None,unk_fired=dfired if dflt is not None else None,risks=sorted(which)))
# conduct slots: answered vs unanswered
for sid,s in slots.items():
    n=f3=text=0
    for a in deals:
        base=ev(a)
        if not any(x['slot']==sid for x in base[3]['ranked']): continue
        n+=1; c3=ct=False
        for o in s['options']:
            e=ev(a,{sid:o['value']}); c3|=e[0]!=base[0]; ct|=e[2]!=base[2]
        f3+=c3; text+=ct
    rows.append(dict(q='conduct: '+sid,n=n,free3=f3,fired=0,text=text,unk_free3=None,unk_fired=None,risks=s['risks']))
json.dump(rows,open(Path(__file__).with_name('ledger.json'),'w'),indent=1)
print('deals',len(deals),'secs',round(time.time()-t))
pc=lambda x,n:'-' if x is None or not n else f"{100*x/n:.0f}%"
print(f"{'question':32}{'applies':>8}{'flip>free3':>11}{'flip>fired':>11}{'flip>text':>10}{'unk>free3':>10}{'unk>fired':>10}  risks")
for r in rows: print(f"{r['q']:32}{r['n']:>8}{pc(r['free3'],r['n']):>11}{pc(r['fired'],r['n']):>11}{pc(r['text'],r['n']):>10}{pc(r['unk_free3'],r['n']):>10}{pc(r['unk_fired'],r['n']):>10}  {' '.join(x[4:] for x in r['risks'])}")
