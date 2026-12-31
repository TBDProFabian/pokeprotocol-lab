"""Independent seeds on the same 85 rosters. Compare both decisions separately and together."""
from pathlib import Path
p=Path('research/offline/active-transfer.mjs')
s=p.read_text()
cut="for(const name of ['g1_4','g1_0','g1_1'])"
assert s.count(cut)==1
s=s.split(cut)[0]
needle='const c=original(v,ctx);'
assert s.count(needle)==1
s=s.replace(needle,needle+"""
    if(v.turn===1&&v.request.active&&!v.request.forceSwitch){
     assert.equal(firstAction,null);
     firstAction=c;
    }""")
s+=r"""
let firstAction;
function paired(name,foe,seed,flip,label){
 function run(){
  firstAction=null;observation=null;applied=false;
  const result=play(name,foe,seed,flip,'native',label);
  assert(firstAction);
  return result;
 }
 assert(!intervene);
 const a=run(),choice=firstAction;
 reference=observation;
 let b=a;
 if(reference&&reference.ranked[0]!==reference.base){
  intervene=true;
  b=run();
  assert(applied);
  assert.equal(choice,firstAction);
  assert.deepEqual(a.own,b.own);assert.deepEqual(a.opp,b.opp);
  assert.deepEqual(a.opening,b.opening);
  const before=x=>x.events.slice(0,x.events.indexOf('|turn|2')+1);
  assert(before(a).length>0);assert.deepEqual(before(a),before(b));
  intervene=false;
 }
 if(!reference)assert(!a.events.includes('|turn|2'));
 return {own:a.own,opp:a.opp,choice,base:a.opening?.base??choice,reference,
  win:a.win,trial:b.win,hash:hash(JSON.stringify(a.events)),trialHash:hash(JSON.stringify(b.events))};
}
function append(file,row){
 fs.appendFileSync(out+file+'.jsonl',JSON.stringify(row)+'\n');
}
for(const [k,foe] of fresh.entries())if(!excluded.includes(k))for(const flip of [false,true]){
 const seed='froslass-probe-1|'+k+'|'+Number(flip);
 const off=paired('g1_4',foe,seed,flip,'off');
 replayAnchor.push([seed,off.own,off.opp,off.choice]);
 append('challenger-off',{seed,k,...off});
}
assert.equal(replayAnchor.length,170);
assert.equal(auditHash('sha256').update(JSON.stringify(replayAnchor)).digest('hex'),'2107bd4f4e21f1e3e2e323b7cb4b8e2028a8a72a8bde7720f845242f729fc5be');
for(const [k,foe] of fresh.entries())if(!excluded.includes(k))for(const flip of [false,true]){
 const seed='factorial-v2|'+k+'|'+Number(flip);
 for(const name of ['g1_4','g1_0','g1_1']){
  const off=paired(name,foe,seed,flip,'off');
  const on=paired(name,foe,seed,flip,'probe');
  assert.deepEqual(on.own,off.own);assert.deepEqual(on.opp,off.opp);
  assert.equal(off.choice,on.base);
  if(off.choice===on.choice)assert.deepEqual(on,off);
  append('factorial',{name,k,seed,off,on});
  count++;
 }
}
assert.equal(count,510);
"""
p.with_name('factorial.mjs').write_text(s)
