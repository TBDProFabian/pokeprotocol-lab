// ExpeL-inspired explicit hypothesis retrieval, with native evidence and family-balanced votes.
import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {support} from '../tactical-intent-memory/concepts.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const band=x=>x===0?'none':x<.5?'low':x<.95?'possible':'high';
const hpBand=x=>x<50?'low':'healthy';
const moves=x=>x.facts.actions;
function damageShape(a){
 const foes=a.damage.filter(d=>d.side==='opp');
 return {targets:foes.length,ko:Math.max(0,...foes.flatMap(d=>d.hypotheses.map(h=>h.koIfAttempted))),
  floorKO:foes.length?Math.max(...foes.map(d=>Math.min(...d.hypotheses.map(h=>h.koIfAttempted)))):0,
  fraction:Math.max(0,...foes.flatMap(d=>d.hypotheses.map(h=>Math.min(2,h.max/Math.max(1,h.hp))))),
  shield:foes.some(d=>d.conditionalTargetSurvival),blocked:foes.some(d=>d.hypotheses.some(h=>h.priorityBlocked)),
  targetLow:foes.some(d=>hpBand(d.hpPct)==='low'),friendlyFire:a.damage.some(d=>d.side==='me')};
}
const relative=(a,p)=>a.damage.some(x=>x.side==='opp'&&p.damage.some(y=>y.side==='opp'&&y.slot===x.slot))?'shared-target':'not-shared';
const orderClass=a=>{
 const relevant=a.damage.filter(d=>d.side==='opp').map(d=>a.order[d.slot]?.relation??'uncertain');
 const xs=relevant.length?relevant:a.order.filter(Boolean).map(x=>x.relation);
 return xs.length&&xs.every(x=>x===xs[0])?xs[0]:'mixed';
};
const cleanVol=m=>m.volatiles.filter(v=>v!=='stall').sort();
export function feature(decision,arm){
 const {base,...alts}=decision.alternatives,alt=alts[arm];
 if(!alt||alt.choice===base.choice)return null;
 const a=moves(base),b=moves(alt);
 const diff=a.map((x,i)=>!eq([x.slot,x.move,x.nativeTarget],[b[i].slot,b[i].move,b[i].nativeTarget])).map((v,i)=>v?i:-1).filter(i=>i>=0);
 assert.equal(diff.length,1);
 const i=diff[0],x=a[i],y=b[i],p=a[1-i],s=decision.facts;
 assert.equal(x.actor,y.actor);assert.deepEqual(a[1-i],b[1-i]);
 const from=damageShape(x),to=damageShape(y),partner=damageShape(p);
 // A coarse key describes the concrete isolated transition and partner tactical role.
 const key=[x.actor,x.move,y.move,p.role,relative(x,p),relative(y,p),x.priority,y.priority,p.priority];
 const ctx={lead:Math.min(2,s.lead),trickRoom:s.trickRoom>0,ownTailwind:s.ownTailwind.active,oppTailwind:s.oppTailwind.active,
  weather:s.weather,terrain:s.terrain,gravity:!!s.gravity,actorHP:hpBand(x.own.hp),actorStatus:x.own.status,actorVol:cleanVol(x.own),
  partnerStatus:p.own.status,partnerVol:cleanVol(p.own),actorBoosts:x.own.boosts,protectStreak:x.own.protectStreak>0,
  opponentSpecial:s.oppActive.filter(Boolean).flatMap(m=>cleanVol(m)).sort(),
  opponentMegaPossible:s.oppActive.some(m=>m?.possibleMega),from,to,partner,risk:x.riskMaxConditionalKO,
  fromOrder:orderClass(x),toOrder:orderClass(y),partnerOrder:orderClass(p),comboFrom:Math.max(0,...base.facts.combo.map(c=>c.conditionalKO)),
  comboTo:Math.max(0,...alt.facts.combo.map(c=>c.conditionalKO))};
 return {key,ctx};
}
export function compatible(a,b){
 if(!eq(a.key,b.key))return false;
 a=a.ctx;b=b.ctx;
 // Never transfer across major known speed, protection or special-state changes.
 for(const k of ['lead','trickRoom','ownTailwind','oppTailwind','weather','terrain','gravity','actorHP','actorStatus','actorVol','partnerStatus','partnerVol','protectStreak','opponentSpecial','opponentMegaPossible'])if(!eq(a[k],b[k]))return false;
 for(const k of ['from','to','partner']){
  const x=a[k],y=b[k];
  if(['targets','shield','blocked','friendlyFire','targetLow'].some(k=>x[k]!==y[k]))return false;
  if(Math.abs(x.ko-y.ko)>.5||Math.abs(x.floorKO-y.floorKO)>.5||Math.abs(x.fraction-y.fraction)>.5)return false;
 }
 // Compare predicted order only for relevant damage targets; condition estimates, not guarantees.
 if(a.fromOrder!==b.fromOrder||a.toOrder!==b.toOrder||Math.abs(a.risk-b.risk)>.5||
    Math.abs(a.comboFrom-b.comboFrom)>.5||Math.abs(a.comboTo-b.comboTo)>.5)return false;
 return true;
}
export function fit(rows,identity){
 const tokens=new Set(),samples=[];
 for(const r of rows){
  assert(r.kind==='exposed-training'&&r.family&&r.event&&!tokens.has(r.nativeToken));tokens.add(r.nativeToken);
  assert(['A','P','S'].every(a=>r.battles[a]?.evidence?.valid&&typeof r.battles[a].win==='boolean'&&['rejected','recovered','defaults','fallbacks'].every(k=>r.battles[a].evidence[k]===0)));
  if(!r.decision)continue;
  const seen=new Set();
  for(const a of ['P','S']){
   const f=feature(r.decision,a);if(!f)continue;
   const choice=r.decision.alternatives[a].choice;if(seen.has(choice))continue;seen.add(choice);
   samples.push({token:r.nativeToken,roster:r.roster,family:r.family,event:r.event,arm:a,feature:f,
    baseWin:r.battles.A.win,alternativeWin:r.battles[a].win,base:r.decision.alternatives.base.signature,alternative:r.decision.alternatives[a].signature});
  }
 }
 return {schema:'pokeprotocol.tactical-fact-memory.v1',identity,trainingGames:rows.length,samples};
}
export function recommend(model,identity,decision){
 if(model.schema!=='pokeprotocol.tactical-fact-memory.v1'||hash(model.identity)!==hash(identity)||!decision)return {arm:'A',reason:'incompatible or no eligible state',support:0};
 const ranked=[];
 for(const arm of ['P','S']){
  const f=feature(decision,arm);if(!f)continue;
  const same=model.samples.filter(s=>eq(s.feature.key,f.key)),neighbors=same.filter(s=>compatible(s.feature,f));
  const vote=support(neighbors);
  ranked.push({arm,exact:same.length,compatible:neighbors.length,support:vote.families,up:vote.up,down:vote.down,mean:vote.mean,positiveEvents:vote.positiveEvents,qualified:vote.qualifying});
 }
 ranked.sort((a,b)=>b.mean-a.mean||b.support-a.support||a.arm.localeCompare(b.arm));
 const best=ranked.find(x=>x.qualified);
 return {arm:best?.arm??'A',reason:best?'matched fact-conditioned family evidence':'insufficient fact-conditioned evidence',support:best?.support??0,ranked};
}
