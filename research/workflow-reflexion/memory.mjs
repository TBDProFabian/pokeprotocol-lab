// Original deterministic AWM/Reflexion-inspired experiment. No external agent,
// model calls, hidden state, or runtime text execution. Workflows are proposals.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {support} from '../tactical-intent-memory/concepts.mjs';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const damageRoles=new Set(['attack','spread','conditional-priority','disrupt']);
const known=new Set([...damageRoles,'protect','speed-control','setup','screen']);
const safeDirect=new Set(['moonblast','shadowball','hypervoice','kowtowcleave']);
const clamp=(x)=>Math.max(0,Math.min(1,x));
const band=x=>x===0?'zero':x<.5?'low':x<.95?'material':'near-certain';
const delta=x=>x>.20?'increase':x<-.20?'decrease':'similar';
const risk=x=>x>=.5?'material-threat':'lower-modeled-threat';
const validateNumber=x=>assert(Number.isFinite(x),'missing tactical number');
const actionClass=(a)=>a.conditional||!safeDirect.has(a.move)?a.move:a.role;
const roleChange=(a,b)=>a.role===b.role?(a.move===b.move?'retarget':'coverage'):b.role==='protect'?'enter-protect':a.role==='protect'?'leave-protect':b.role==='speed-control'?'establish-speed':a.role==='speed-control'?'leave-speed':b.role==='setup'||b.role==='screen'?'establish-support':a.role==='setup'||a.role==='screen'?'leave-support':'change-offense';
const spans=(a)=>a.damage.filter(d=>d.side==='opp');
function damage(a){
 const ds=spans(a);
 for(const d of ds){assert(d.hypotheses.length);for(const h of d.hypotheses){validateNumber(h.koIfAttempted);validateNumber(h.max);validateNumber(h.hp);}}
 return {targets:ds.length,ko:Math.max(0,...ds.map(d=>Math.min(...d.hypotheses.map(h=>h.koIfAttempted)))) ,
  ceiling:Math.max(0,...ds.flatMap(d=>d.hypotheses.map(h=>h.koIfAttempted))),
  fraction:ds.reduce((s,d)=>s+Math.min(...d.hypotheses.map(h=>clamp(h.max/Math.max(1,h.hp)))),0),
  shield:ds.some(d=>d.conditionalTargetSurvival),blocked:ds.some(d=>d.hypotheses.some(h=>h.priorityBlocked)),
  friendly:a.damage.some(d=>d.side==='me')};
}
function order(a){const ds=spans(a);const k=(ds.length?ds.map(d=>a.order[d.slot]):a.order).filter(Boolean).map(o=>o.relation);
 return k.length&&k.every(x=>x===k[0])?k[0]:'mixed-or-unknown';}
const targetRelation=(a,p)=>spans(a).some(d=>spans(p).some(q=>q.slot===d.slot))?'shared':'separate';
const comb=j=>Math.max(0,...j.combo.map(c=>c.conditionalKO));
const speedMode=s=>[s.trickRoom>0,s.ownTailwind.active,s.oppTailwind.active];
const timer=s=>!s.active?'off':s.remaining===null?'unknown':s.remaining===1?'expires':'multiple';
const majorVol=v=>v.filter(x=>['substitute','encore','disable','taunt','choicelock','commanded','commanding','charge','twoturnmove','mustrecharge','confusion'].includes(x)).sort();
// Explicit workflow hypotheses are mechanism-specific. No same-team or species
// fingerprint required at the generalized level. Exact side-effect move classes
// are retained where the calculator does not establish equivalence.
export function describe(d,arm){
 if(!d||!['P','S'].includes(arm))return null;
 const base=d.alternatives.base,alt=d.alternatives[arm];
 if(!alt||alt.choice===base.choice)return null;
 const a=base.facts.actions,b=alt.facts.actions;
 assert(a.length===2&&b.length===2);
 const dif=a.map((x,i)=>!eq([x.actor,x.slot,x.move,x.nativeTarget],[b[i].actor,b[i].slot,b[i].move,b[i].nativeTarget])?i:-1).filter(i=>i>=0);
 assert.equal(dif.length,1,'not an isolated decision');
 const i=dif[0],x=a[i],y=b[i],p=a[1-i];
 assert.equal(x.actor,y.actor);assert.equal(x.slot,y.slot);assert.deepEqual(p,b[1-i]);
 assert([x,y,p].every(z=>known.has(z.role)));
 validateNumber(base.eval.score);validateNumber(alt.eval.score);
 assert(alt.eval.score>=base.eval.score-.3500000001,'outside legal ranked neighborhood');
 for(const q of [x,y,p]){validateNumber(q.riskMaxConditionalKO);validateNumber(q.priority);}
 const s=d.facts,from=damage(x),to=damage(y),partner=damage(p);
 const kind=roleChange(x,y);
 const facts={kind,actor:x.actor,from:x.move,to:y.move,fromRole:x.role,toRole:y.role,partner:p.move,partnerRole:p.role,lead:s.lead,phase:d.state.phase,
  actorHP:x.own.hp,actorBoosts:x.own.boosts,partnerBoosts:p.own.boosts,actorStatus:x.own.status,actorVol:majorVol(x.own.volatiles),partnerVol:majorVol(p.own.volatiles),partnerStatus:p.own.status,
  protectStreak:x.own.protectStreak,actorRisk:x.riskMaxConditionalKO,partnerRisk:p.riskMaxConditionalKO,
  speedMode:speedMode(s),ownTailwind:timer(s.ownTailwind),oppTailwind:timer(s.oppTailwind),weather:s.weather,terrain:s.terrain,gravity:!!s.gravity,
  possibleMega:s.oppActive.some(m=>m?.possibleMega),opponentSpecial:s.oppActive.filter(Boolean).flatMap(m=>majorVol(m.volatiles)).sort(),
  fromDamage:from,toDamage:to,partnerDamage:partner,fromPriority:x.priority,toPriority:y.priority,partnerPriority:p.priority,
  fromOrder:order(x),toOrder:order(y),partnerOrder:order(p),targetBefore:targetRelation(x,p),targetAfter:targetRelation(y,p),
  comboBefore:comb(base.facts),comboAfter:comb(alt.facts)};
 const problems=[];
 // Avoid transferring guessed interactions through conditions not represented by the workflow.
 if([from,to,partner].some(z=>z.friendly||z.shield||z.blocked))problems.push('friendly-fire, shield or priority-block uncertainty');
 if(s.gravity||facts.actorVol.length||facts.partnerVol.length||facts.opponentSpecial.length)problems.push('special field or volatile interaction');
 if(x.own.status||p.own.status)problems.push('status interaction');
 if(y.role==='protect'&&x.own.protectStreak>0)problems.push('consecutive Protect');
 if(x.conditional||y.conditional||p.conditional)problems.push('conditional action cannot be transferred as ordinary action');
 // Unsafe examples remain in episodic memory, but never evidence for an executable workflow.
 // Keep only mechanism-relevant comparisons. Weather matters directly for
 // Blizzard/Veil and potential special interactions; other observed damage
 // estimates already incorporate weather/terrain. Never generalize across
 // Trick Room, differing priority classes, or potential opposing Mega state.
 const weatherSensitive=[x,y,p].some(z=>['blizzard','auroraveil'].includes(z.move));
 const common=[kind,actionClass(x),actionClass(y),p.role,s.lead>1?'multi-lead':'small-lead',
  s.trickRoom>0,x.priority,y.priority,p.priority,facts.possibleMega,
  weatherSensitive?s.weather:'modeled',from.targets,to.targets,partner.targets];
 let relevant;
 if(kind==='enter-protect'||kind==='leave-protect'){
  relevant=[risk(facts.actorRisk),risk(facts.partnerRisk),band(Math.max(from.ko,to.ko)),
    band(partner.ko),delta(facts.comboAfter-facts.comboBefore)];
 }else if(kind==='establish-speed'||kind==='leave-speed'){
  relevant=[facts.ownTailwind,facts.oppTailwind,facts.partnerOrder,risk(facts.actorRisk),
    band(Math.max(from.ko,to.ko))];
 }else if(kind==='establish-support'||kind==='leave-support'){
  relevant=[x.own.boosts,risk(facts.actorRisk),risk(facts.partnerRisk),band(Math.max(from.ceiling,to.ceiling))];
 }else{
  relevant=[risk(facts.actorRisk),facts.fromOrder,facts.toOrder,
    delta(to.ko-from.ko),delta(to.fraction-from.fraction),
    delta(facts.comboAfter-facts.comboBefore),facts.targetBefore,facts.targetAfter];
 }
 const context=[...common,...relevant];
 const keys=problems.length?[]:[{scope:'mechanism',key:context},{scope:'concrete',key:[x.actor,x.move,y.move,p.move,...context]}];
 return {facts,problems,keys};
}
export function reflect(row,arm){
 const observation=describe(row.decision,arm);if(!observation)return null;
 for(const a of ['A',arm])assert(row.battles[a].evidence.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>row.battles[a].evidence[k]===0));
 const baseWin=row.battles.A.win,alternativeWin=row.battles[arm].win;
 assert(typeof baseWin==='boolean'&&typeof alternativeWin==='boolean');
 const outcome=baseWin===alternativeWin?(baseWin?'both-win':'both-lose'):(alternativeWin?'rescued':'regressed');
 const f=observation.facts;
 const observationId=digest({token:row.nativeToken,choice:row.decision.alternatives[arm].choice});
 const hypothesis=outcome==='rescued'?'Investigate when this transition improves conversion; the modeled facts are candidate explanations, not verified causes.':outcome==='regressed'?'Investigate why this transition discarded a winning continuation; retain as counterevidence.':'No demonstrated change to terminal outcome; do not treat this as positive reinforcement.';
 return {id:observationId,token:row.nativeToken,family:row.family,event:row.event,arm,baseWin,alternativeWin,outcome,
  observed:{from:f.from,to:f.to,actor:f.actor,partner:f.partner,turn:row.decision.turn,baselineEarlyKO:row.battles.A.ko,modelFacts:f},
  hypothesis,eligible:!observation.problems.length,problems:observation.problems,keys:observation.keys};
}
const procedures={
 'enter-protect':['Check the actor threat and consecutive Protect state','Confirm unchanged partner can make progress','Compare conditional direct and combined KO estimates before conceding the attack'],
 'leave-protect':['Check modeled threat to actor and partner','Compare available attack with current defensive action','Verify conditional knockout progress and partner targeting'],
 'establish-speed':['Check Trick Room and Tailwind timers','Compare normal speed-order scenarios and partner order','Compare immediate damage opportunity before committing'],
 'leave-speed':['Check remaining speed control and partner order','Compare speed-control opportunity to immediate attack','Check relative threat and conditional KO estimates'],
 'establish-support':['Check current boosts and modeled threat','Compare opportunity cost of the support action','Verify unchanged partner can advance positioning'],
 'leave-support':['Check existing boosts and modeled threat','Compare immediate damage against further setup','Verify unchanged partner can progress'],
 'retarget':['Compare defensive scenarios for both targets','Check partner overlap and combined knockout estimates','Check attack order and conditional target survival'],
 'coverage':['Compare damage fractions and conditional KO estimates','Check attack order and partner overlap','Preserve move-specific conditions and side effects'],
 'change-offense':['Check action classes and move-order differences','Compare damage and conditional KO opportunity','Check partner overlap and protection uncertainty']};
const reverse=rows=>rows.map(r=>({...r,baseWin:r.alternativeWin,alternativeWin:r.baseWin}));
export function fit(rows,identity){
 const tokens=new Set(),episodes=[],groups=new Map();
 for(const r of rows){
  assert(r.kind==='exposed-training'&&r.family&&r.event&&!tokens.has(r.nativeToken),'unapproved or duplicate training row');tokens.add(r.nativeToken);
  assert(['A','P','S'].every(a=>typeof r.battles[a]?.win==='boolean'&&r.battles[a].evidence?.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>r.battles[a].evidence[k]===0)),'invalid source evidence');
  const choices=new Set();
  for(const arm of ['P','S']){
   const choice=r.decision?.alternatives[arm]?.choice;
   if(!choice||choice===r.decision.alternatives.base.choice||choices.has(choice))continue;choices.add(choice);
   const e=reflect(r,arm);assert(e);episodes.push(e);
   for(const k of e.keys){const id=digest(k),g=groups.get(id)??{...k,id,kind:e.observed.modelFacts.kind,episodes:[]};g.episodes.push(e);groups.set(id,g);}
  }
 }
 const workflows=[...groups.values()].map(g=>{
  const v=support(g.episodes),negative=support(reverse(g.episodes));
  const state=v.qualifying&&negative.qualifying?'conflict':v.qualifying?'provisional-positive':negative.qualifying?'counterevidence':'insufficient';
  const {episodes:es,...rest}=g;
  return {...rest,steps:[...procedures[g.kind],'Retrieve independent family evidence and contradictory episodes','Abstain unless evidence and safety gates pass'],state,support:v,counterevidence:negative,episodeIds:es.map(e=>e.id)};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 return {schema:'pokeprotocol.workflow-reflexion.v1',identity,sourceRows:rows.length,sourceFamilies:new Set(rows.map(r=>r.family)).size,episodes,workflows};
}
export function recommend(model,identity,decision){
 if(model.schema!=='pokeprotocol.workflow-reflexion.v1'||digest(model.identity)!==digest(identity)||!decision)return {arm:'A',reason:'identity mismatch or no eligible decision',candidates:[]};
 const lookup=new Map(model.workflows.map(w=>[w.id,w])),candidates=[];
 for(const arm of ['P','S']){
  const obs=describe(decision,arm);if(!obs)continue;
  if(obs.problems.length){candidates.push({arm,state:'unsafe',problems:obs.problems,matches:[]});continue;}
  const matches=obs.keys.map(k=>lookup.get(digest(k))).filter(Boolean);
  const negative=matches.some(g=>g.state==='counterevidence'||g.state==='conflict');
  const positive=matches.filter(g=>g.state==='provisional-positive').sort((a,b)=>Number(b.scope==='concrete')-Number(a.scope==='concrete')||b.support.mean-a.support.mean||b.support.families-a.support.families)[0];
  candidates.push({arm,state:negative?'veto':positive?'proposed':'abstain',matches:matches.map(g=>({id:g.id,scope:g.scope,state:g.state,families:g.support.families,mean:g.support.mean,positiveEvents:g.support.positiveEvents})),
   proposed:positive?.id??null,mean:positive?.support.mean??0,families:positive?.support.families??0});
 }
 const best=candidates.filter(c=>c.state==='proposed').sort((a,b)=>b.mean-a.mean||b.families-a.families||a.arm.localeCompare(b.arm))[0];
 return {arm:best?.arm??'A',reason:best?'provisional workflow supported by independent families':'no supported safe workflow',workflow:best?.proposed??null,candidates};
}
