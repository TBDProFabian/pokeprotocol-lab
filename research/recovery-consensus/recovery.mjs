// Public-information scenario consensus. No actual battle fork, private opponent
// stats, live choices, or future outcomes. Offline research proposal only.
import assert from 'node:assert/strict';
const templates={
 assumed:null,
 frail:{hp:0,atk:32,def:0,spa:32,spd:0,spe:2},
 physicalBulk:{hp:32,atk:0,def:32,spa:0,spd:2,spe:0},
 specialBulk:{hp:32,atk:0,def:2,spa:0,spd:32,spe:0},
 fast:{hp:0,atk:32,def:0,spa:2,spd:0,spe:32},
 slow:{hp:2,atk:32,def:0,spa:32,spd:0,spe:0}
};
export const SCENARIOS=Object.keys(templates);
export function views(view){
 assert(view.opp.mons.every(m=>m.evsKnown===false&&m.stats===undefined&&m.hp===undefined&&m.maxhp===undefined),'hidden opponent data');
 return Object.entries(templates).map(([name,evs])=>[name,evs?{...view,opp:{...view.opp,mons:view.opp.mons.map(m=>({...m,set:{...m.set,evs:{...evs}}}))}}:view]);
}
function compare(b,a){
 assert.deepEqual(Object.keys(a),SCENARIOS);assert.deepEqual(Object.keys(b),SCENARIOS);
 const dif=Object.fromEntries(SCENARIOS.map(k=>[k,a[k].score-b[k].score]));
 const ds=Object.values(dif);assert(ds.every(Number.isFinite));
 return {deltas:dif,mean:ds.reduce((s,x)=>s+x,0)/ds.length,worst:Math.min(...ds),best:Math.max(...ds),positive:ds.filter(x=>x>=.03).length,assumed:dif.assumed};
}
export function select(base,alternatives){
 const candidates=alternatives.map(a=>({choice:a.choice,metrics:compare(base.scores,a.scores)}));
 // Predetermined score-unit thresholds: at least four of six illustrative
 // assumptions show an improvement, positive equal-scenario mean, no large
 // modeled loss, and no substantial loss under original assumed spread.
 // Equal weighting is a diagnostic convention, not calibrated likelihood.
 const qualified=candidates.filter(x=>x.metrics.positive>=4&&x.metrics.mean>=.05&&x.metrics.worst>=-.20&&x.metrics.assumed>=-.15);
 qualified.sort((a,b)=>b.metrics.mean-a.metrics.mean||b.metrics.worst-a.metrics.worst||b.metrics.positive-a.metrics.positive||a.choice.localeCompare(b.choice));
 return {chosen:qualified[0]??null,candidates,qualified:qualified.length};
}
export function propose(view,actual,player,ops){
 const original=JSON.stringify(view),slots=ops.slotActions(view),legal=new Set(ops.jointActions(view,slots).map(ops.encodeJoint));
 assert(legal.has(actual),'baseline not in legal action space');
 const candidate=new Map();
 const add=(r)=>{const choice=ops.encodeJoint(r.joint);assert(legal.has(choice));candidate.set(choice,r.joint);};
 // Candidate union of top three under each public spread scenario, plus the
 // original baseline, top eight assumed choices, best ranked switch and Mega.
 // Full joint actions are evaluated as joint plans, never credit one slot.
 const scenarioViews=views(view),models=[];
 for(const [name,v] of scenarioViews){
  const m=ops.buildModel(v,ops.dex);m.positionWeight=ops.POSITION_WEIGHT;m.legacy=false;
  const ranks=player.rank(m,slots);assert(ranks.length);
  for(const r of ranks.slice(0,name==='assumed'?8:3))add(r);
  if(name==='assumed'){
   const b=ranks.find(r=>ops.encodeJoint(r.joint)===actual);assert(b,'baseline absent from native rank');add(b);
   for(const pred of [r=>r.joint.some(a=>a.kind==='switch'),r=>r.joint.some(a=>a.kind==='move'&&a.mega)]){const x=ranks.find(pred);if(x)add(x);}
  }
  // Fresh model per SP scenario. Native defense caching is scoped to one
  // modeled opponent plan; never reuse a cache between different plans.
  const model=ops.buildModel(v,ops.dex);model.positionWeight=ops.POSITION_WEIGHT;model.legacy=false;
  const opp=ops.opponentPlan(model);
  models.push({name,model,opp});
 }
 assert.equal(JSON.stringify(view),original);
 const scored=[...candidate].map(([choice,joint])=>{
  const scores={};
  for(const {name,model,opp} of models){
   const e=ops.evaluate(model,joint.map(a=>ops.planSlot(model,a)),opp);
   assert(['score','offense','defense','support'].every(k=>Number.isFinite(e[k])));scores[name]=e;
  }
  return {choice,joint,scores};
 });
 const b=scored.find(x=>x.choice===actual);assert(b);
 const result=select(b,scored.filter(x=>x.choice!==actual));
 assert.equal(JSON.stringify(view),original);
 return {base:b,alternative:result.chosen?scored.find(x=>x.choice===result.chosen.choice):null,judgment:result.chosen,candidates:result.candidates,qualified:result.qualified,considered:scored.length-1,
  scenarios:SCENARIOS,assumption:'six illustrative legal SP configurations including the original assumed view; no actual opponent spreads, exact HP or pending actions; scores are native heuristic estimates, not win probabilities'};
}
