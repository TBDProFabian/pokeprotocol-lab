import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const stateDigest=digest;
export function fit(rows,identity){
 const seeds=new Set(),samples=[];
 for(const r of rows){
  assert(r.kind==='exposed-training'&&typeof r.family==='string'&&r.family.length>0&&!seeds.has(r.nativeToken));seeds.add(r.nativeToken);
  assert(['A','P','S'].every(a=>r.battles[a]?.evidence?.valid&&typeof r.battles[a].win==='boolean'&&['rejected','recovered','defaults','fallbacks'].every(k=>r.battles[a].evidence[k]===0)));
  if(!r.decision)continue;
  for(const a of ['P','S']){
   const x=r.decision.alternatives[a],b=r.decision.alternatives.base;
   if(x.choice===b.choice)continue;
   // Concrete before/after joint semantics and matched win/loss, not merely global policy labels.
   samples.push({token:r.nativeToken,roster:r.roster,family:r.family,event:r.event,state:r.decision.state,base:b.signature,alternative:x.signature,
      baseWin:r.battles.A.win,alternativeWin:r.battles[a].win,arm:a,baseEval:b.eval,alternativeEval:x.eval});
  }
 }
 return {schema:'pokeprotocol.decision-memory-family.v2',identity,trainingGames:rows.length,samples};
}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const types=s=>s.active.flatMap(m=>m.types).sort();
const sim=(a,b)=>{
 if(!eq(a.own.active.map(m=>m.species).sort(),b.own.active.map(m=>m.species).sort()))return 0;
 if(a.own.alive-a.opp.alive!==b.own.alive-b.opp.alive)return 0;
 if((a.field.trickRoom>0)!==(b.field.trickRoom>0))return 0;
 if(!eq(a.own.active.map(m=>[m.species,m.status,m.boosts]).sort(),b.own.active.map(m=>[m.species,m.status,m.boosts]).sort()))return 0;
 let n=0;
 if(eq(a.opp.active.map(m=>m.species).sort(),b.opp.active.map(m=>m.species).sort()))n+=4;
 if(eq(types(a.opp),types(b.opp)))n+=2;
 if(a.field.weather===b.field.weather)n++;
 if(a.field.terrain===b.field.terrain)n++;
 if(eq(a.own.conditions,b.own.conditions)&&eq(a.opp.conditions,b.opp.conditions))n++;
 if(eq(a.own.active.map(m=>m.hp),b.own.active.map(m=>m.hp)))n++;
 return n/10;
};
export function recommend(model,identity,decision){
 if(model.schema!=='pokeprotocol.decision-memory-family.v2'||digest(model.identity)!==digest(identity)||!decision)return {arm:'A',reason:'incompatible or no eligible state',support:0};
 const {state,alternatives}=decision;
 const ranked=[];
 for(const a of ['P','S']){
  const alt=alternatives[a],base=alternatives.base;
  if(alt.choice===base.choice)continue;
  const exact=model.samples.filter(s=>eq(s.base,base.signature)&&eq(s.alternative,alt.signature));
  const neighbors=exact.map(s=>({...s,similarity:sim(state,s.state)})).filter(s=>s.similarity>=.45);
  // Deduplicate same native state/decision if P and S proposed the identical joint, then use one vote per source family (a parent plus all generated siblings).
  const groups=new Map(),seen=new Set();
  for(const s of neighbors){const k=s.token+JSON.stringify(s.alternative);if(seen.has(k))continue;seen.add(k);const xs=groups.get(s.family)??[];xs.push(s);groups.set(s.family,xs);}
  const deltas=[...groups.values()].map(xs=>xs.reduce((sum,s)=>sum+Number(s.alternativeWin)-Number(s.baseWin),0)/xs.length);
  const up=deltas.filter(d=>d>0).length,down=deltas.filter(d=>d<0).length,mean=deltas.reduce((s,d)=>s+d,0)/Math.max(1,deltas.length);
  const events=new Set(neighbors.map(s=>s.event)).size;
  const positiveEvents=new Set([...groups.values()].filter((xs,i)=>deltas[i]>0).flatMap(xs=>xs.map(s=>s.event))).size;
  ranked.push({arm:a,support:groups.size,up,down,mean,events,positiveEvents,exact:exact.length,compatible:neighbors.length,qualified:groups.size>=3&&events>=2&&positiveEvents>=2&&up>=2&&up>=2*down&&mean>=.20});
 }
 ranked.sort((a,b)=>b.mean-a.mean||b.support-a.support||a.arm.localeCompare(b.arm));
 const best=ranked.find(x=>x.qualified);
 return {arm:best?.arm??'A',reason:best?'matched concrete action evidence':'insufficient compatible decision evidence',support:best?.support??0,ranked};
}
