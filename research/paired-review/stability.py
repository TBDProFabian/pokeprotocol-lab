"""Vary simulator RNG alone. Preserve both agent seeds and frozen preview."""
from pathlib import Path
p = Path('research/offline/paired-review.mjs')
s, tail = p.read_text().split('const pairs=[];')
for old, new in [('seed,keepLog:true','seed:battleSeed,keepLog:true'),
                 ('result.seed===seed','result.seed===battleSeed')]:
    assert s.count(old) == 1
    s = s.replace(old, new)
s += r"""
let battleSeed;
const tokens=new Set();
for(record of holdoutRecords){
 const {name,seed,side,foe,own,opp,base,choice}=record;
 if(base===choice)continue;
 const enemy=field.test.find(x=>x.id===foe);
 function run(on){
  forced=on;
  const r=play(name,enemy,seed,side==='p2','native','off');
  assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
  return r;
 }
 let original;
 for(let k=0;k<=6;k++){
  battleSeed=k?seed+'|stability-v1|'+k:seed;
  const token=name+'|'+seedFrom(battleSeed).join();
  assert(!tokens.has(token));tokens.add(token);
  const off=run(false),on=run(true);
  const first=x=>x.trace.find(t=>t.side!==side&&t.request==='move').choice;
  if(!k){
   assert.equal(hash(JSON.stringify(on.events)),record.hash);
   original=first(on);
  }
  assert.equal(first(off),original);assert.equal(first(on),original);
  const row={name,seed,foe,k,off:off.win,on:on.win};
  fs.appendFileSync(out+'robust.jsonl',JSON.stringify(row)+'\n');
 }
}
assert.equal(tokens.size,76*7);
log('stability',total);
"""
p.write_text(s)
