from pathlib import Path
p=Path('research/offline/froslass-active.mjs')
s=p.read_text().split('function stage(label')[0]
assert s.count('const opening=attach(')==1
s=s.replace('const opening=attach(', "const opening=label==='off'?()=>null:attach(")
s=s.replace('return {opening:opening(),','return {trace:trace.decisions,opening:opening(),')
s+="""
const pairs=[];
const names=Object.keys(all);
assert.equal(names.length,15);
for(const [i,name] of names.entries()){
 const k=Math.floor(i*training.length/names.length),foe=training[k];
 for(const flip of [false,true]){
  const seed=plan.schedule['master-md-v1|froslass|screen|'+(2*k+Number(flip))].seed;
  const off=play(name,foe,seed,flip,'native','off');
  const on=play(name,foe,seed,flip,'native','screen');
  const index=off.trace.findIndex(t=>t.side===off.side&&t.request==='move');
  assert(index>=0);assert.deepEqual(off.trace.slice(0,index),on.trace.slice(0,index));
  assert.equal(off.trace[index].choice,on.opening.base);assert.equal(on.trace[index].choice,on.opening.choice);
  assert.deepEqual(off.own,on.own);assert.deepEqual(off.opp,on.opp);
  const changed=on.opening.base!==on.opening.choice;
  if(!changed){assert.deepEqual(off.trace,on.trace);assert.deepEqual(off.events,on.events);assert.equal(off.win,on.win);}
  const moves=x=>x.events.slice(0,x.events.indexOf('|turn|2')).filter(l=>l.startsWith('|move|')).map(l=>l.split('|').slice(2,5));
  log('paired',{name,foe:foe.id,flip,off:off.win,on:on.win,changed,reason:on.opening.reason,base:on.opening.base,choice:on.opening.choice,offMoves:moves(off),onMoves:moves(on)});
  pairs.push({off,on,changed});
  fs.appendFileSync(out+'pairs.jsonl',JSON.stringify({off,on,changed})+'\\n');
 }
}
log('impact',{stats,total,off:pairs.filter(x=>x.off.win).length,on:pairs.filter(x=>x.on.win).length,rescued:pairs.filter(x=>!x.off.win&&x.on.win).length,regressed:pairs.filter(x=>x.off.win&&!x.on.win).length});
"""
p.with_name('paired-review.mjs').write_text(s)
