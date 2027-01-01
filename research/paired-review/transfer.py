"""Offline fixed-context evaluation. No fitting on target outcomes."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
# The public lookahead cannot simulate a disguised replacement entering mid-search.
# Decline the whole tree before expansion, even when Illusion is only on the bench.
search=Path('research/public-lookahead/search.mjs')
code=search.read_text()
needle='s.preview.length===6&&'
assert code.count(needle)==1
search.write_text(code.replace(needle,needle+"s.preview.every(x=>!['illusion','imposter'].includes(String(x.ability).toLowerCase())&&!x.moves.some(m=>String(m).toLowerCase()==='transform'))&&"))
s=p.read_text().split('const pairs=[];')[0]
def patch(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
patch(' const agents=flip?', """ if(style==='transfer')alter(us,four=>{
 const i=four.indexOf(3);
 if(i===0||i===1){
  const pair=[four[1-i],four[2]].join('/');
  if(pair==='1/4'||pair==='6/2'){
   nomination=pair;
   if(intervene)[four[i],four[2]]=[four[2],four[i]];
  }
 }
 return four;
 });
 const agents=flip?""")
s+=r"""
let nomination,intervene;
{
const source=[...field.train,...field.select,...field.test];
const blocked=new Set(source.map(keySix)),priorEvents=new Set(source.map(x=>x.event));
const historical=[...past,...['dec24.json','dec24-final.json'].flatMap(f=>json(root+f).map(parseSheet))];
const pool=[];
for(const f of historical){
 if(!f.valid||!f.event||priorEvents.has(f.event)||blocked.has(keySix(f)))continue;
 blocked.add(keySix(f));pool.push(f);
}
assert(pool.length>0);
assert.deepEqual(all.g1_4.sets.map(base).map(x=>x.toLowerCase()),['froslass','primarina','sneasler','kingambit','basculegion','archaludon']);
const rows=[],uniqueSeeds=new Set();
save('transfer-panel.json',pool.map(f=>({id:f.id,event:f.event,roster:keySix(f)})));
for(const [n,f] of pool.entries()){
 for(const flip of [false,true]){
  const seed='transfer-v1|'+n+'|'+Number(flip);
  const token=seedFrom(seed).join();
  assert(!uniqueSeeds.has(token));uniqueSeeds.add(token);
  nomination=null;intervene=false;
  const a=play('g1_4',f,seed,flip,'transfer','holdout');
  const context=nomination;
  let b=a;
  if(context){
   intervene=true;nomination=null;
   b=play('g1_4',f,seed,flip,'transfer','holdout');
   assert.equal(nomination,context);
   const expected=a.own.slice(),i=expected.indexOf(2);
   [expected[i],expected[2]]=[expected[2],expected[i]];
   assert.deepEqual(b.own,expected);assert.deepEqual(a.opp,b.opp);
  }
  const unsupported=f.team.some(m=>['illusion','imposter'].includes(String(m.ability).toLowerCase())||m.moves.some(t=>String(t).toLowerCase()==='transform'));
  if(unsupported)for(const result of [a,b]){
   assert.equal(result.opening.reason,'unsupported-opening');
   assert.equal(result.opening.base,result.opening.choice);
  }
  const row={seed,n,unsupported,event:f.event,flip,context,keep:a.win,trial:b.win,own:a.own};
  rows.push(row);fs.appendFileSync(out+'transfer.jsonl',JSON.stringify(row)+'\n');
 }
 if(n%10===0)log('progress',{n,size:pool.length});
}
assert.equal(rows.length,2*pool.length);
log('transfer',{total,events:new Set(pool.map(f=>f.event)).size,rosters:pool.length,eligible:rows.filter(r=>r.context).length});
}
"""
p.write_text(s)
