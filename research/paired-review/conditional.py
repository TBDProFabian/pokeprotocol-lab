"""Repeat only cross-event nominated swaps with active decision logic on both sides."""
from pathlib import Path
p = Path('research/offline/paired-review.mjs')
s = p.read_text().split(' const orig=us.player.choose.bind(us.player);')[0]
# Use the paired engine before its record-forcing wrapper.
assert 'const pairs=[];' in s
s = s.split('const pairs=[];')[0]
for old,new in [('seed,keepLog:true','seed:battleSeed,keepLog:true'),
                ('result.seed===seed','result.seed===battleSeed'),
                (' const agents=flip?', """ if(swap)alter(us,four=>{
 const i=four.indexOf(3);assert(i===0||i===1);
 [four[i],four[2]]=[four[2],four[i]];return four;
 });
 const agents=flip?""")]:
    assert s.count(old)==1
    s=s.replace(old,new)
s+=r"""
import {gunzipSync} from 'node:zlib';
const frozenRecords=JSON.parse(gunzipSync(Buffer.from(read('research/paired-review/holdout.b64'),'base64')));
const leadNominations=JSON.parse(read('research/paired-review/nominations.json'));
assert.equal(new Set(leadNominations).size,38);
let battleSeed,swap;
const tokens=new Set();
for(const record of frozenRecords.filter(x=>x.name==='g1_4'&&leadNominations.includes(x.seed))){
 const {name,seed,side,foe,own,opp}=record;
 function run(flag){
  swap=flag;
  const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','holdout');
  const expected=own.slice();
  if(flag){
   const i=own.indexOf(2);assert(i===0||i===1);
   [expected[i],expected[2]]=[expected[2],expected[i]];
  }
  assert.deepEqual(r.own,expected);assert.deepEqual(r.opp,opp);
  return r;
 }
 for(let k=0;k<=6;k++){
  battleSeed=k?seed+'|swap-check-v1|'+k:seed;
  const token=seedFrom(battleSeed).join();
  assert(!tokens.has(token));tokens.add(token);
  const a=run(false),b=run(true);
  if(!k)assert.equal(hash(JSON.stringify(a.events)),record.hash);
  const row={seed,foe,k,own,keep:a.win,swap:b.win,changed:b.opening.base!==b.opening.choice};
  fs.appendFileSync(out+'swap.jsonl',JSON.stringify(row)+'\n');
 }
}
assert.equal(tokens.size,38*7);
log('swap-check',total);
"""
p.write_text(s)
