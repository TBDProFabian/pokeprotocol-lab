from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('let record,arm;')[0]
needle='if(!first||v.request.forceSwitch)return c;'
assert s.count(needle)==1
s=s.replace(needle,"""if(v.turn===2&&v.request.active&&!v.request.forceSwitch){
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
    """+needle)
s+=r"""
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {projection} from '../public-lookahead/search.mjs';
let record,observation,intervene=false,reference,applied;
let changed=0;
const arm='active';
for(record of holdoutRecords){
 const {name,foe,seed,side,own,opp}=record;
 observation=null;
 const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
 assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
 assert.equal(hash(JSON.stringify(r.events)),record.hash);
 assert.equal(r.win,record.win);
 assert(observation);
 reference=observation;
 let trial=r;
 if(reference.ranked[0]!==reference.base){
  intervene=true;observation=null;applied=false;
  trial=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
  assert(applied);
  assert.deepEqual(trial.own,own);assert.deepEqual(trial.opp,opp);
  const before=x=>x.events.slice(0,x.events.indexOf('|turn|2')+1);
  assert(before(r).length>0);assert.deepEqual(before(r),before(trial));
  intervene=false;changed++;
 }
 fs.appendFileSync(out+'paired-turn2.jsonl',JSON.stringify({name,foe,seed,reference,win:r.win,trial:trial.win})+'\n');
}
assert.equal(changed,72);log('turn-two-verified',{games:holdoutRecords.length});
"""
p.with_name('shadow.mjs').write_text(s)
