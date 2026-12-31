from pathlib import Path
p=Path('research/offline/probe.mjs')
s=p.read_text().split('for(const [k,foe] of fresh.entries())')[0]
needle=' const trace=tracePlayers'
assert s.count(needle)==1
s=s.replace(needle,""" const original=us.player.choose.bind(us.player);
 us.player.choose=(v,ctx)=>{
    const c=original(v,ctx);
    if(v.turn===2&&v.request.active&&!v.request.forceSwitch){
     assert.equal(observation,null);
     const view=structuredClone(v);
     const legal=new Set(projection(view).legal);
     assert(legal.has(c),JSON.stringify({c,legal:[...legal]}));
     const model=buildModel(view,dex);
     model.positionWeight=POSITION_WEIGHT;
     const ranked=new HeuristicPlayer(dex,{temperature:0}).rank(model,slotActions(view));
     const choices=[...new Set(ranked.map(x=>encodeJoint(x.joint)))].filter(x=>legal.has(x));
     assert(choices.length);
     if(intervene){
       assert.equal(c,reference.base);
       assert.deepEqual(choices.slice(0,3),reference.ranked);
       applied=true;
       return choices[0];
     }
     observation={base:c,ranked:choices.slice(0,3),legal:legal.size,alive:[view.me.aliveCount,view.opp.aliveCount],revealed:view.opp.mons.length};
    }
    
    return c;
 };
 """+needle)
s+=r"""

import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {projection} from '../public-lookahead/search.mjs';

let observation,intervene=false,reference,applied,count=0;
assert.equal(fresh.length,87);
for(const name of ['g1_0','g1_1'])for(const [k,foe] of fresh.entries())if(!excluded.includes(k))for(const flip of [false,true]){
 const seed='transfer-v1|'+k+'|'+Number(flip);
 const run=()=>play(name,foe,seed,flip,'native','off');
 observation=null;
 const r=run();
 reference=observation;
 let trial=r;
 if(reference&&reference.ranked[0]!==reference.base){
  intervene=true;observation=null;applied=false;
  trial=run();
  assert(applied);
  assert.deepEqual(trial.own,r.own);assert.deepEqual(trial.opp,r.opp);
  const before=x=>x.events.slice(0,x.events.indexOf('|turn|2')+1);
  assert(before(r).length>0);assert.deepEqual(before(r),before(trial));
  intervene=false;
 }
 if(!reference)assert(!r.events.includes('|turn|2'));
 fs.appendFileSync(out+'transfer.jsonl',JSON.stringify({name,k,seed,reference,win:r.win,trial:trial.win})+'\n');
 count++;
}
assert.equal(count,340);
"""
assert s.count("const opening=attach(")==1
s=s.replace("const opening=attach(","const opening=label==='off'?()=>null:attach(")
p.with_name('transfer.mjs').write_text(s)
