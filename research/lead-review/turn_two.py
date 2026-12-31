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
     observation={base:c,ranked:choices.slice(0,3),legal:legal.size,alive:[view.me.aliveCount,view.opp.aliveCount],revealed:view.opp.mons.length};
    }
    """+needle)
s+=r"""
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {projection} from '../public-lookahead/search.mjs';
let record,observation;
const arm='active';
for(record of holdoutRecords){
 const {name,foe,seed,side,own,opp}=record;
 observation=null;
 const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
 assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
 assert.equal(hash(JSON.stringify(r.events)),record.hash);
 assert.equal(r.win,record.win);
 fs.appendFileSync(out+'shadow.jsonl',JSON.stringify({name,foe,seed,observation,win:r.win})+'\n');
}
log('shadow-verified',{games:holdoutRecords.length});
"""
p.with_name('shadow.mjs').write_text(s)
