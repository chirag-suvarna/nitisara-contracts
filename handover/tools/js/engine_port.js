// JS port of tools/engine.py with the v3 patch, for the prototype only. Checked against the Python engine by build/parity.js.
var NS_RISKS=/*RISKS*/, NS_CONST=/*CONST*/;
var NS_ENGINE=(function(){
var MH=["mumbai","navi mumbai","pune","thane","nagpur","nashik","aurangabad","kolhapur","solapur"],IT=["saas","it_support","software"];
var ENT={proprietorship:"sole proprietorship",partnership:"partnership firm",company:"company",llp:"limited liability partnership",trust_society:"trust or society"};
var SENS={bank_card:"bank or card details",health:"health records",biometrics:"biometrics",passwords:"passwords",children:"children's data"};
function ent(n){n=n||"";if(/\bllp\b/i.test(n))return "llp";if(/(private limited|pvt\.? ?ltd|\bltd\b|\blimited\b|\bopc\b)/i.test(n))return "company";return null}
function g(a,k,d){return a[k]===undefined||a[k]===null?d:a[k]}
function derive(a){var f={};f.role=a.role;f.category=a.category;var ue=ent(a.user_name)||a.user_entity_answer||"proprietorship",oe=ent(a.other_name);
 f.user_entity=ue;f.other_entity=oe||"unknown";f.provider_entity=a.role=="provider"?ue:f.other_entity;f.customer_entity=a.role=="customer"?ue:f.other_entity;
 f.customer_is_company=["company","llp"].indexOf(f.customer_entity)>=0;f.firm_registered=a.firm_registered||"not_asked";
 var unit=g(a,"fee_unit","month"),fee=+a.fee_amount,py={month:12,year:1}[unit];
 if(unit==="milestone"){py=a.milestones_per_year;if(!Number.isInteger(py)||py<1||py>52)throw new Error("milestones_per_year must be an integer from 1 to 52 for milestone fees")}
 if(py===undefined)throw new Error("unsupported fee_unit");
 f.annual_fee_value=fee*py;f.fee_model=unit=="milestone"?"milestones":"fixed";f.billing_frequency=g(a,"billing_frequency","monthly");f.billing_timing=g(a,"billing_timing","after_period");
 f.provider_msme=g(a,"provider_msme","not_sure");f.payment_days=parseInt(g(a,"payment_days",30));if(f.provider_msme==="yes")f.payment_days=Math.min(f.payment_days,45);f.initial_term_months=parseInt(g(a,"initial_term_months",12));f.termination_notice_days=parseInt(g(a,"termination_notice_days",60));
 f.personal_data=g(a,"personal_data","no");var sc=g(a,"sensitive_categories",[]),sens=sc.filter(function(s){return s!="none"&&s!="abroad"});
 f.sensitive_data=sens.length>0;f.sensitive_list=sens;f.data_abroad=sc.indexOf("abroad")>=0;
 f.onsite=!!a.onsite;f.guards=!!a.guards;f.subcontractors=!!a.subcontractors;f.core_activity=!!a.core_activity;f.security_asked=!!a.security_asked;
 f.group_involved=g(a,"group_answer","no")!="no";f.group_role={pay:"pay for the work",receive_direct:"receive or direct the work"}[a.group_answer]||"be involved";
 f.their_arbitration=a.their_paper=="yes_arbitration";f.provider_gst_registered=!!g(a,"provider_gst_registered",true);
 f.scope_short=a.scope_state?a.scope_state=="vague":(a.service_description||"").length<300;f.open_terms=a.open_terms||[];
 f.sl_uptime=["none",null].indexOf(g(a,"uptime_target","none"))<0;f.chat_only=a.support_channels=="whatsapp_only";
 f.user_city=a.user_city;f.court_city=a.court_city||a.user_city;f.court_home=f.court_city.trim().toLowerCase()==f.user_city.trim().toLowerCase();
 f.user_state=MH.indexOf(a.user_city.trim().toLowerCase())>=0?"Maharashtra":"other";f.breach_notice_hours=IT.indexOf(a.category)>=0?4:24;f.routes_to_review=g(a,"customer_type","none")!="none";
 var m=f.annual_fee_value/12,arr=f.billing_timing=="after_period"?(f.billing_frequency=="quarterly"?3:1):0,nc=m*f.termination_notice_days/30,cap=m*12;
 f.monthly_fee=m;f.contract_value=m*f.initial_term_months;f.cap_amount=cap;f.super_cap_amount=cap*2;f.notice_cost=nc;f.walkaway_loss=Math.max(0,m*(f.initial_term_months-2)-nc);
 if(unit==="milestone"&&f.billing_timing==="on_milestone")arr=12/py;
 f.credit_exposure=m*(arr+(f.payment_days+7)/30);f.gst_on_fee=f.annual_fee_value*NS_CONST.gst_rate_percent/100;f.msme_rate=NS_CONST.msme_rate_percent;return f}
function inr(x){var n=Math.floor(Math.abs(x)+0.5),s=String(n);if(s.length>3){var h=s.slice(0,-3),t=s.slice(-3);s=h.replace(/\B(?=(\d{2})+(?!\d))/g,",")+","+t}return (x<0&&n>0?"-":"")+s}
function tv(f,a){var prov=a.role=="provider"?a.user_name:a.other_name,cust=a.role=="customer"?a.user_name:a.other_name;
 var sens=f.sensitive_list.map(function(s){return SENS[s]}),st=sens.length>1?sens.slice(0,-1).join(", ")+" and "+sens[sens.length-1]:(sens[0]||"personal data");
 var v={provider_name:prov,customer_name:cust,user_party_name:a.user_name,other_party_name:a.other_name,court_city:f.court_city,user_city:f.user_city,
  initial_term_months:String(f.initial_term_months),termination_notice_days:String(f.termination_notice_days),user_entity_type:ENT[f.user_entity]||"business",sensitive_data_categories:st,
  group_role:f.group_role,msme_rate:f.msme_rate.toFixed(2)};
 ["contract_value","cap_amount","super_cap_amount","walkaway_loss","credit_exposure","gst_on_fee","annual_fee_value","monthly_fee","notice_cost"].forEach(function(k){v[k]=inr(f[k])});return v}
function fill(s,v){return s.replace(/\{\{(\w+)\}\}/g,function(_,k){if(!(k in v))throw new Error("undefined placeholder "+k);return v[k]})}
var SEV={Critical:0,Serious:1,Notable:2},TIER={A:0,B:1,C:2};
function evaluate(a){var f=derive(a),v=tv(f,a),fired=[];
 NS_RISKS.forEach(function(r){if(!(new Function("f","return ("+r.t+")"))(f))return;var va=null;r.v.forEach(function(x){if(!va&&(x.role==f.role||x.role=="any"))va=x});if(!va)throw new Error(r.id+" has no wording for "+f.role);
  var w=va.w,text=w.duty?w.duty:w["if"]+", "+w.and+", "+w.then;va.ad.forEach(function(ad){if((new Function("f","return ("+ad.when+")"))(f))text+=" "+ad.text});
  fired.push({id:r.id,group:va.group,tier:va.tier,severity:va.severity,rupees:typeof va.rv=="string"?f[va.rv]:(va.rv||0),title:fill(va.title,v),text:fill(text,v)})});
 function key(x){return [x.group=="other_side"?0:1,x.tier?TIER[x.tier]:3,0,SEV[x.severity],-x.rupees,x.id]}
 fired.sort(function(p,q){var a1=key(p),b1=key(q);for(var i=0;i<6;i++){if(a1[i]<b1[i])return -1;if(a1[i]>b1[i])return 1}return 0});
 var free=fired.filter(function(x){return x.group=="other_side"}).slice(0,3).map(function(x){return x.id});return {facts:f,ranked:fired,free:free}}
return {evaluate:evaluate,inr:inr}})();
if(typeof module!="undefined")module.exports=NS_ENGINE;
