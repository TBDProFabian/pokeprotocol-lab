// Second, predeclared exploratory alternative: typed opportunities and
// mechanism-dependent distance instead of exact all-field matches.
// Prior out-of-fold results have been exposed; this is hypothesis development.
import {fit as episodicFit,describe,digest} from './memory.mjs';
import {support} from '../tactical-intent-memory/concepts.mjs';
const direct=new Set(['moonblast','shadowball','hypervoice','kowtowcleave']);
const pattern=f=>[f.kind,direct.has(f.from)?f.fromRole:f.from,direct.has(f.to)?f.toRole:f.to,f.partnerRole,f.speedMode[0],f.fromPriority,f.toPriority,f.partnerPriority,f.possibleMega,
 ['blizzard','auroraveil'].some(m=>[f.from,f.to,f.partner].includes(m))?f.weather:'modeled'];
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const num=(a,b)=>Math.min(1,Math.abs(a-b));
const cat=(a,b)=>Number(!eq(a,b));
const sign=(a,b)=>a-b>.2?1:a-b<-.2?-1:0;
const risk=f=>f.actorRisk>=.5;
const avg=x=>x.reduce((n,z)=>n+z,0)/x.length;
const mode=f=>f.kind;
export const radius=.35;
export function distance(a,b){
 if(!eq(pattern(a),pattern(b)))return Infinity;
 const shared=[num(Math.min(2,a.lead)/2,Math.min(2,b.lead)/2),cat(a.speedMode,b.speedMode),num(a.actorRisk,b.actorRisk),
  num(a.partnerRisk,b.partnerRisk),cat(a.partnerOrder,b.partnerOrder)];
 const ko=[num(a.fromDamage.ko,b.fromDamage.ko),num(a.toDamage.ko,b.toDamage.ko),num(a.partnerDamage.ko,b.partnerDamage.ko)];
 const target=[cat(a.targetBefore,b.targetBefore),cat(a.targetAfter,b.targetAfter)];
 const combined=num((a.comboAfter-a.comboBefore)/2,(b.comboAfter-b.comboBefore)/2);
 let relevant;
 if(['enter-protect','leave-protect'].includes(mode(a))){
  // Do not generalize a Protect lesson across the threshold for a material modeled incoming KO threat.
  if(risk(a)!==risk(b))return Infinity;
  relevant=[num(a.actorHP/100,b.actorHP/100),num(a.actorRisk,b.actorRisk),...ko,combined,cat(a.fromOrder,b.fromOrder),cat(a.toOrder,b.toOrder)];
 }else if(['establish-speed','leave-speed'].includes(mode(a))){
  if(a.ownTailwind!==b.ownTailwind||a.oppTailwind!==b.oppTailwind)return Infinity;
  relevant=[cat(a.partnerOrder,b.partnerOrder),cat(a.fromOrder,b.fromOrder),cat(a.toOrder,b.toOrder),...ko];
 }else if(['establish-support','leave-support'].includes(mode(a))){
  if(risk(a)!==risk(b)||!eq(a.actorBoosts,b.actorBoosts))return Infinity;
  relevant=[num(a.actorRisk,b.actorRisk),num(a.partnerRisk,b.partnerRisk),num(a.fromDamage.ceiling,b.fromDamage.ceiling),num(a.toDamage.ceiling,b.toDamage.ceiling),...ko];
 }else{
  relevant=[...ko,...target,combined,cat(a.fromOrder,b.fromOrder),cat(a.toOrder,b.toOrder),
   num((a.toDamage.fraction-a.fromDamage.fraction)/2,(b.toDamage.fraction-b.fromDamage.fraction)/2),
   cat(sign(a.toDamage.ko,a.fromDamage.ko),sign(b.toDamage.ko,b.fromDamage.ko))];
 }
 return .25*avg(shared)+.75*avg(relevant);
}
const reverse=rows=>rows.map(e=>({...e,baseWin:e.alternativeWin,alternativeWin:e.baseWin}));
export function fit(rows,identity){
 const base=episodicFit(rows,identity),groups=new Map();
 for(const e of base.episodes.filter(x=>x.eligible)){
  const key=pattern(e.observed.modelFacts),id=digest(key),g=groups.get(id)??{id,key,kind:e.observed.modelFacts.kind,episodes:[]};
  g.episodes.push(e);groups.set(id,g);
 }
 const work=base.workflows;
 const workflows=[...groups.values()].map(g=>{
  const v=support(g.episodes),counter=support(reverse(g.episodes));
  const steps=work.find(w=>w.kind===g.kind).steps;
  return {id:g.id,key:g.key,kind:g.kind,steps,state:v.qualifying?'provisional-positive':counter.qualifying?'counterevidence':'insufficient',
   support:v,counterevidence:counter,episodeIds:g.episodes.map(e=>e.id)};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 return {...base,schema:'pokeprotocol.workflow-reflexion-graded.v1',workflowDistanceRadius:radius,workflows};
}
export function recommend(model,identity,decision){
 if(model.schema!=='pokeprotocol.workflow-reflexion-graded.v1'||model.workflowDistanceRadius!==radius||digest(model.identity)!==digest(identity)||!decision)
  return {arm:'A',reason:'identity mismatch or no eligible state',candidates:[]};
 const index=new Map(model.episodes.map(e=>[e.id,e])),groups=new Map(model.workflows.map(w=>[w.id,w]));
 const candidates=[];
 for(const arm of ['P','S']){
  const o=describe(decision,arm);if(!o)continue;
  if(o.problems.length){candidates.push({arm,state:'unsafe',problems:o.problems,matches:[]});continue;}
  const w=groups.get(digest(pattern(o.facts)));
  if(!w){candidates.push({arm,state:'abstain',matches:[],mean:0,families:0});continue;}
  const neighbors=w.episodeIds.map(id=>index.get(id)).map(e=>({e,d:distance(o.facts,e.observed.modelFacts)})).filter(x=>x.d<=radius);
  const v=support(neighbors.map(x=>x.e)),counter=support(reverse(neighbors.map(x=>x.e)));
  // Counterevidence even from a broader workflow vetoes a proposed intervention.
  // No vote is manufactured from distance or the number of repeated siblings.
  const negative=counter.qualifying||w.counterevidence.qualifying;
  const state=negative?'veto':v.qualifying?'proposed':'abstain';
  candidates.push({arm,state,matches:[{id:w.id,scope:'mechanism-neighborhood',state,families:v.families,mean:v.mean,positiveEvents:v.positiveEvents,
   distances:neighbors.map(x=>({episodeId:x.e.id,distance:x.d})),counterevidence:counter}],proposed:state==='proposed'?w.id:null,mean:v.mean,families:v.families});
 }
 const best=candidates.filter(c=>c.state==='proposed').sort((a,b)=>b.mean-a.mean||b.families-a.families||a.arm.localeCompare(b.arm))[0];
 return {arm:best?.arm??'A',reason:best?'mechanism-specific neighboring family evidence':'no supported safe workflow',workflow:best?.proposed??null,candidates};
}
