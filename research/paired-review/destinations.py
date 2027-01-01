"""Reproduce all 400 frozen games and reverse one voluntary double switch at a time."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
needle=' const trace=tracePlayers'
assert s.count(needle)==1
s=s.replace(needle,""" const preserved=us.player.choose.bind(us.player);
 us.player.choose=(v,ctx)=>{
   const choice=preserved(v,ctx);
   if(!v.request.active||v.request.forceSwitch)return choice;
   if(/^switch [1-4], *switch [1-4]$/.test(choice)){
    switchLog.push({turn:v.turn,choice});
    if(v.turn===reverseTurn){
     assert(!didChange);didChange=true;
     return choice.split(/, */).reverse().join(', ');
    }
   }
   return choice;
 };
 const trace=tracePlayers""")
s+=r"""
let switchLog,reverseTurn,didChange;
forced=true;
let checked=0;
for(record of holdoutRecords){
 const {name,seed,side,foe,own,opp}=record;
 function once(turn){
  switchLog=[];reverseTurn=turn;didChange=false;
  const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
  assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
  assert.equal(didChange,turn!==0);
  return r;
 }
 const a=once(0);
 assert.equal(hash(JSON.stringify(a.events)),record.hash);assert.equal(a.win,record.win);
 const opportunities=switchLog.slice();
 for(const {turn,choice} of opportunities){
  const b=once(turn);
  const prefix=x=>x.events.slice(0,x.events.indexOf('|turn|'+turn));
  assert.deepEqual(prefix(a),prefix(b));
  const enemy=x=>x.trace.filter(t=>t.side!==side&&t.request==='move')[turn-1]?.choice;
  assert(enemy(a));assert.equal(enemy(a),enemy(b));
  const row={name,seed,side,foe,turn,choice,base:a.win,reverse:b.win,original:a.events,alternative:b.events};
  fs.appendFileSync(out+'destinations.jsonl',JSON.stringify(row)+'\n');checked++;
 }
}
save('destinations-summary.json',{checked,total,originals:holdoutRecords.length});
"""
p.write_text(s)
