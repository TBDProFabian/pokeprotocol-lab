from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
s=s.replace(' const trace=tracePlayers',""" const orig=us.player.choose.bind(us.player);
 let first=true;
 us.player.choose=(v,ctx)=>{
   const c=orig(v,ctx);
   if(!first||v.request.forceSwitch)return c;
   first=false;assert.equal(v.turn,1);assert.equal(c,record.base);
   return forced?record.choice:c;
 };
 const trace=tracePlayers""")
s+="""
import {gunzipSync} from 'node:zlib';
const holdoutRecords=JSON.parse(gunzipSync(Buffer.from(read('research/paired-review/holdout.b64'),'base64')));
assert.equal(holdoutRecords.length,400);
let record,forced;
const pairs=[];
for(record of holdoutRecords){
 const {name,seed,side,foe,own,opp,base,choice}=record;
 function run(on){
  forced=on;
  const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
  assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
  return r;
 }
 const off=run(false),on=base===choice?off:run(true);
 assert.equal(hash(JSON.stringify(on.events)),record.hash);
 assert.equal(on.win,record.win);
 const row={name,seed,foe,changed:base!==choice,off:off.win,on:on.win,events:base===choice?[]:off.events};
 fs.appendFileSync(out+'comparison.jsonl',JSON.stringify(row)+'\\n');
 pairs.push(row);
}
for(const name of ['control','g1_4']){
 const a=pairs.filter(x=>x.name===name);assert.equal(a.length,200);
 log('paired-result',{name,off:a.filter(x=>x.off).length,on:a.filter(x=>x.on).length,rescues:a.filter(x=>!x.off&&x.on).length,regressions:a.filter(x=>x.off&&!x.on).length});
}
"""
p.write_text(s)
