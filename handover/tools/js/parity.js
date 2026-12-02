if(!process.argv[2]){console.error('usage: node parity.js <out_dir>');process.exitCode=2;}
if(process.argv[2]){
const E=require(process.argv[2]+'/engine.js'),D=require(process.argv[2]+'/parity.json');let bad=0,first=null;
for(const d of D){let r;try{r=E.evaluate(d.a)}catch(e){bad++;first=first||String(e);continue}
 const ok=JSON.stringify(r.ranked.map(x=>x.id))==JSON.stringify(d.ranked)&&JSON.stringify(r.free)==JSON.stringify(d.free)&&JSON.stringify(r.ranked.map(x=>x.title))==JSON.stringify(d.titles)
  &&JSON.stringify(r.ranked.filter(x=>r.free.includes(x.id)).map(x=>x.text))==JSON.stringify(d.texts);
 if(!ok){bad++;first=first||JSON.stringify([d.a.role,d.ranked.slice(0,5),r.ranked.map(x=>x.id).slice(0,5)])}}
console.log(`${D.length-bad} of ${D.length} deals identical (rank order, free three, every title, free-three text)`,first||'');
process.exitCode=bad?1:0;
}
