"""Audit the first 2v1 turn. Compare the next distinct scored legal joint, with no hindsight selection."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
needle=' const trace=tracePlayers'
assert s.count(needle)==1
s=s.replace(needle,""" const preserve=us.player.choose.bind(us.player);
 us.player.choose=(v,ctx)=>{
  const choice=preserve(v,ctx);
  if(!closing && v.request.active&&!v.request.forceSwitch&&v.me.aliveCount===2&&v.opp.aliveCount===1&&
    v.me.mons.filter(m=>m.active&&!m.fainted).length===2){
   const model=buildModel(v,dex);model.positionWeight=POSITION_WEIGHT;
   const ranked=new HeuristicPlayer(dex,{temperature:0}).rank(model,slotActions(v)).map(x=>encodeJoint(x.joint));
   const other=ranked.find(x=>x.replaceAll(' ','')!==choice.replaceAll(' ',''))||null;
   closing={turn:v.turn,choice,other};
   if(testNext&&other)return other;
  }
  return choice;
 };
 const trace=tracePlayers""")
s+=r"""
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
let closing,testNext;
forced=true;
for(record of holdoutRecords){
 const {name,seed,side,foe,own,opp}=record;
 function once(flag){
  closing=null;testNext=flag;
  const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
  assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);return r;
 }
 const a=once(false);
 assert.equal(hash(JSON.stringify(a.events)),record.hash);assert.equal(a.win,record.win);
 const original=closing;
 const b=original?.other?once(true):a;
 if(b!==a){
  assert.deepEqual(closing,original);
  const prefix=x=>x.events.slice(0,x.events.indexOf('|turn|'+original.turn));
  assert.deepEqual(prefix(a),prefix(b));
  const enemy=x=>x.trace.filter(t=>t.side!==side&&t.request==='move')[original.turn-1]?.choice;
  assert(enemy(a));assert.equal(enemy(a),enemy(b));
 }
 const row={name,seed,foe,original,base:a.win,alternative:b.win};
 fs.appendFileSync(out+'closing.jsonl',JSON.stringify(row)+'\n');
}
save('closing-summary.json',total);
"""
p.write_text(s)
