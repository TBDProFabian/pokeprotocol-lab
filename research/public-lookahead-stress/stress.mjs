// Fixed sensitivity study of all seven observed interventions; no new policy.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {positionValue} from '../../champions-lab/src/engine/policy/search.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {projection,stable,plans,construct} from '../public-lookahead/search.mjs';
const other=s=>s==='p1'?'p2':'p1',round=x=>Math.round(x*1e6)/1e6,mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const value=(b,s)=>Math.max(-4,Math.min(4,positionValue(b,s)));
function submit(b,s,choice){assert(b.choose(s,choice),JSON.stringify({s,choice,error:b.getSide(s).choice.error}));}
function finish(b,dex,assume,stop){
 for(let guard=0;guard<20&&!b.ended;guard++){
  let progress=false;
  for(const s of ['p1','p2']){
   const side=b.getSide(s),req=side.activeRequest;
   if(!req||req.wait||side.isChoiceDone()||(b.turn>=stop&&!req.forceSwitch))continue;
   submit(b,s,new HeuristicPlayer(dex,{temperature:0,seed:1}).choose(buildView(b,s,assume)));
   progress=true;
  }
  if(!progress){assert(b.turn>=stop,'rollout stalled');return;}
 }
 assert(b.ended||b.turn>=stop&&!b.sides.some(s=>s.activeRequest?.forceSwitch&&!s.activeRequest.wait&&!s.isChoiceDone()),'rollout guard');
}
function ranked(v,dex){
 const model=buildModel(v,dex);model.positionWeight=POSITION_WEIGHT;
 return [...new Set(new HeuristicPlayer(dex,{temperature:0}).rank(model,slotActions(v)).map(x=>encodeJoint(x.joint)))].slice(0,3);
}
export function stress(v,decision,dex){
 const p=projection(v),root=createHash('sha256').update(stable(p)).digest('hex');
 assert.equal(root,decision.root);assert.equal(v.turn,1);
 const assume=makePlayer({type:'heuristic',temperature:0},dex,1).assume;
 const original=plans(p,dex),leads=original[0].enemy.slice(5,7),bench=[1,2,3,4,5,6].filter(i=>!leads.includes(String(i)));
 const worlds=[];
 for(let i=0;i<bench.length;i++)for(let j=i+1;j<bench.length;j++)for(let profile=0;profile<2;profile++){
  const plan={...original[profile],id:worlds.length,enemy:'team '+leads+bench[i]+bench[j]};
  worlds.push({plan,profile,bench:[bench[i],bench[j]]});
 }
 assert.equal(worlds.length,12);
 const traces=[],skips=[];
 for(const {plan,profile,bench} of worlds){
  const b=construct(p,plan,root+':stress:'+plan.id+':initial');
  if(stable(projection(buildView(b,p.side,assume)))!==stable(p)){skips.push({world:plan.id,reason:'public-root-mismatch'});continue;}
  const enemy=ranked(buildView(b,other(p.side),assume),dex);
  if(enemy.length!==3){skips.push({world:plan.id,reason:'fewer-than-three-opponent-actions'});continue;}
  for(const opposingChoice of enemy)for(let sample=0;sample<2;sample++){
   const seed=root+':stress:'+plan.id+':'+sample;
   const cells=[];
   try{
    for(const choice of [decision.base.choice,decision.alternative.choice]){
     const sim=construct(p,plan,seed);
     assert.equal(stable(projection(buildView(sim,p.side,assume))),stable(p),'sample root mismatch');
     for(const s of ['p1','p2'])submit(sim,s,s===p.side?choice:opposingChoice);
     finish(sim,dex,assume,2);const one=value(sim,p.side);
     finish(sim,dex,assume,3);const two=value(sim,p.side);
     cells.push({choice,one:round(one),two:round(two)});
    }
    traces.push({world:plan.id,profile,bench,opposingChoice,sample,cells,one:round(cells[1].one-cells[0].one),two:round(cells[1].two-cells[0].two)});
   }catch(e){skips.push({world:plan.id,opposingChoice,sample,reason:String(e)});}
  }
 }
 const stats=traces.length?{cells:traces.length,mean:round(mean(traces.map(x=>x.two))),worst:Math.min(...traces.map(x=>x.two)),positive:traces.filter(x=>x.two>0.001).length,
  worlds:Array.from({length:12},(_,i)=>{const xs=traces.filter(x=>x.world===i);return {id:i,cells:xs.length,mean:xs.length?round(mean(xs.map(x=>x.two))):null,worst:xs.length?Math.min(...xs.map(x=>x.two)):null};})}:null;
 const robust=!!stats&&stats.cells===72&&skips.length===0&&stats.mean>=.15&&stats.worst>=-.5&&stats.positive>=45&&stats.worlds.every(x=>x.mean>0);
 return {root,baseline:decision.base.choice,candidate:decision.alternative.choice,stats,robust,traces,skips};
}
