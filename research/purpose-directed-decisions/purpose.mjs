// Research-only purpose-directed proposal, no learned weights or policy promotion.
// Every input is a visible decision-time fact or native ranked legal action.
import assert from 'node:assert/strict';
import {role} from '../tactical-fact-memory/facts.mjs';
export const MAX_TURN=10;
export const MAX_SCORE_COST=.10;
const damageRoles=new Set(['attack','spread','conditional-priority','disrupt']);
const ordinaryDamage=a=>damageRoles.has(a.role)&&!a.conditional;
const active=s=>s.mons.filter(m=>m.active&&!m.fainted);
const clamp=x=>Math.max(0,Math.min(1,x));
export function scope(view){
 if(view.request.forceSwitch||!view.request.active||view.turn<1||view.turn>MAX_TURN||active(view.me).length!==2||!active(view.opp).length)return null;
 const delta=view.me.aliveCount-view.opp.aliveCount;
 // Unknown opponent HP is an interval, not an observation. Only classify HP
 // advantage/disadvantage when the interval supports it.
 const own=view.me.mons.filter(m=>!m.fainted).reduce((s,m)=>s+m.hpPct/100,0);
 const foeMin=view.opp.mons.filter(m=>!m.fainted).reduce((s,m)=>s+m.hpPct/100,0),foeMax=foeMin+view.opp.unrevealed;
 const position=delta<0||delta===0&&own<foeMin-.5?'behind':delta>0||delta===0&&own>foeMax+.5?'ahead':'even-or-uncertain';
 return {phase:view.turn<=2?'opening':'midgame',position,delta,ownHP:own,foeHPLower:foeMin,foeHPUpper:foeMax};
}
const supported=j=>j.length===2&&j.every(a=>a.kind==='move'&&!a.mega&&role(a)!=='unknown');
const finite=e=>['score','offense','defense','support'].every(k=>Number.isFinite(e[k]));
export function neighborhood(ranked,actual,encode){
 const b=ranked.find(x=>encode(x.joint)===actual);
 if(!b)return {reason:'baseline missing from rank',base:null,alternatives:[]};
 if(!supported(b.joint))return {reason:'baseline switch, pass, Mega or unsupported action',base:b,alternatives:[]};
 assert(finite(b.eval));
 const alternatives=ranked.filter(r=>supported(r.joint)&&finite(r.eval)&&r.eval.score>=b.eval.score-MAX_SCORE_COST&&
  r.joint.filter((a,i)=>encode([a])!==encode([b.joint[i]])).length===1).sort((a,b)=>b.eval.score-a.eval.score||encode(a.joint).localeCompare(encode(b.joint)));
 // Keep all legal one-slot alternatives inside the predeclared native score
 // tolerance. No forcing a change when the native proposal is already good.
 return {reason:alternatives.length?'candidate neighborhood':'no close legal isolated alternative',base:b,alternatives};
}
const damagingOptions=(state,foe,slot,publicState)=>{
 // OTS threats are candidate actions, not a prediction of the opponent.
 const m=state.oppActive[foe];
 const first=publicState.opp.active.find(x=>x.species===m?.species)?.first;
 return state.risk[slot].filter(r=>r.foe===foe&&!(r.move==='fakeout'&&first===false));
};
function before(a,r){
 return a.priority>r.priority||a.priority===r.priority&&a.order[r.foe]?.relation==='before';
}
const incoming=(a,state,pub)=>Math.max(0,...state.oppActive.flatMap((m,i)=>m?damagingOptions(state,i,a.slot,pub).filter(r=>!before(a,r)).flatMap(r=>r.hypotheses.map(h=>h.koIfAttempted)):[]));
const floorRisk=(a,state,pub)=>Math.max(0,...state.oppActive.flatMap((m,i)=>m?damagingOptions(state,i,a.slot,pub).filter(r=>!r.conditional&&!before(a,r)).map(r=>Math.min(...r.hypotheses.map(h=>h.koIfAttempted))):[]));
const dangerousField=(state,actions)=>state.gravity||state.oppActive.some(x=>x?.volatiles.some(v=>['substitute','commanding','commanded','twoturnmove','charge','mustrecharge'].includes(v)))||
 actions.some(a=>a.own.volatiles.some(v=>['encore','disable','taunt','commanding','commanded','twoturnmove','charge','mustrecharge','confusion'].includes(v))||a.own.status==='slp'||a.own.status==='frz');
function targetFacts(a,state,pub){
 const result=[];
 if(!ordinaryDamage(a)||a.damage.some(d=>d.side==='me')||incoming(a,state,pub)>=.5)return result;
 for(const d of a.damage.filter(x=>x.side==='opp')){
  assert(d.hypotheses.length);
  if(d.conditionalTargetSurvival||d.hypotheses.some(h=>h.priorityBlocked))continue;
  // Normal order against every known damaging action of this target. Protect,
  // switches and redirection are explicitly unresolved even when this passes.
  if(!damagingOptions(state,d.slot,a.slot,pub).every(r=>before(a,r)))continue;
  if(!d.hypotheses.every(h=>Number.isFinite(h.koIfAttempted)&&Number.isFinite(h.min)&&h.hp>0))continue;
  result.push({slot:d.slot,ko:Math.min(...d.hypotheses.map(h=>h.koIfAttempted)),fraction:Math.min(...d.hypotheses.map(h=>clamp(h.min/h.hp))),accuracy:a.accuracy});
 }
 return result;
}
function metrics(joint,state,pub){
 assert(joint.actions.length===2);
 const by=joint.actions.map(a=>targetFacts(a,state,pub));
 const targets=[0,1].map(slot=>{
  const xs=by.flatMap(a=>a.filter(d=>d.slot===slot));
  let ko=Math.max(0,...xs.map(x=>x.ko)),progress=clamp(xs.reduce((s,x)=>s+x.fraction,0));
  // Only credit combination as illustrative static-board opportunity when
  // individual minimum sampled damage fractions sum past current HP.
  // Unknown target choices, intervening effects and correlation are not solved.
  if(xs.length===2&&xs.reduce((s,x)=>s+x.fraction,0)>=1.05)ko=Math.max(ko,xs[0].accuracy*xs[1].accuracy);
  return {slot,ko,progress};
 });
 return {targets,by,ko:targets.reduce((n,x)=>n+x.ko,0),progress:targets.reduce((n,x)=>n+x.progress,0)};
}
const goodKO=(m)=>m.targets.filter(t=>t.ko>=.8).length;
const noLostKO=(b,a)=>b.targets.every(t=>t.ko<.8||a.targets[t.slot].ko>=t.ko-.10);
const maxProgress=m=>Math.max(0,...m.map(x=>x.fraction));
const maxKO=m=>Math.max(0,...m.map(x=>x.ko));
const disruption=(state)=>state.oppActive.filter(Boolean).some(m=>m.movePriorities.some(x=>['followme','ragepowder','allyswitch','wideguard','quickguard'].includes(x.id)));
const canProtect=(state)=>state.oppActive.filter(Boolean).every(m=>m.ability!=='unseenfist'&&!m.movePriorities.some(x=>x.id==='feint')&&!m.possibleMega);
function tailwindSwing(actor,partner,state,pub){
 if(actor.move!=='tailwind'||state.ownTailwind.active||state.trickRoom||!ordinaryDamage(partner)||actor.speed.low<=partner.speed.high)return false;
 if(incoming(actor,state,pub)>=.25)return false;
 return partner.damage.some(d=>{
  if(d.side!=='opp'||d.conditionalTargetSurvival||d.hypotheses.some(h=>h.priorityBlocked))return false;
  const f=state.oppActive[d.slot];
  return f&&partner.priority===0&&partner.order[d.slot]?.relation==='after'&&partner.speed.low*2>f.speed.high&&
   damagingOptions(state,d.slot,partner.slot,pub).every(r=>r.priority<=partner.priority)&&
   // The setter must already act ahead of the modeled target threats.
   damagingOptions(state,d.slot,actor.slot,pub).every(r=>before(actor,r));
 });
}
export function assess(base,alt,state,pub,position){
 const b=base.facts.actions,a=alt.facts.actions;
 const diff=b.map((x,i)=>x.move!==a[i].move||x.nativeTarget!==a[i].nativeTarget?i:-1).filter(i=>i>=0);
 assert.equal(diff.length,1);const i=diff[0],x=b[i],y=a[i],p=b[1-i];
 assert.equal(x.actor,y.actor);assert.equal(x.slot,y.slot);assert.deepEqual(p,a[1-i]);
 if(dangerousField(state,[...b,...a])||y.conditional||y.damage.some(d=>d.side==='me'))return null;
 if(!finite(base.eval)||!finite(alt.eval)||alt.eval.score<base.eval.score-MAX_SCORE_COST)return null;
 const bm=metrics(base.facts,state,pub),am=metrics(alt.facts,state,pub),features={base:bm,alternative:am,actorRiskBefore:incoming(x,state,pub),actorSampledThreatFloor:floorRisk(x,state,pub),partnerRiskBefore:incoming(p,state,pub),
  nativeScoreDelta:alt.eval.score-base.eval.score,nativeSupportDelta:alt.eval.support-base.eval.support,nativeDefenseGain:base.eval.defense-alt.eval.defense};
 const changedSupport= !damageRoles.has(x.role)&&x.role!=='protect';
 const supportLoss=base.eval.support-alt.eval.support;
 const reasons=[];
 // No one rule equates a conditional damage number to the outcome.
 // Require useful native-ranked actions and an explicit improvement.
 if(ordinaryDamage(y)&&!disruption(state)&&noLostKO(bm,am)&&goodKO(am)>goodKO(bm)&&am.ko-bm.ko>=.65&&
    supportLoss<=.12&&(!changedSupport||position.position!=='ahead'||features.actorRiskBefore>=.5)){
  reasons.push({id:'credible-first-ko',priority:4,gain:am.ko-bm.ko,description:'Adds a credible sampled knockout opportunity before a known damaging response without discarding an existing one.'});
 }
 const redundant=bm.by[1-i].some(t=>t.ko>=.8&&x.damage.some(d=>d.side==='opp'&&d.slot===t.slot)&&!y.damage.some(d=>d.side==='opp'&&d.slot===t.slot));
 if(redundant&&ordinaryDamage(x)&&ordinaryDamage(y)&&!disruption(state)&&noLostKO(bm,am)&&goodKO(bm)>=1&&
    am.progress-bm.progress>=.35&&am.ko>=bm.ko-.1&&supportLoss<=.10){
  reasons.push({id:'avoid-overlap',priority:2,gain:am.progress-bm.progress,description:'Preserves a modeled knockout and moves otherwise overlapping damage toward another target.'});
 }
 if(y.role==='protect'&&x.role!=='protect'&&x.own.protectStreak===0&&canProtect(state)&&
    features.actorSampledThreatFloor>=.8&&features.nativeDefenseGain>=.10&&noLostKO(bm,am)&&
    (maxKO(am.by[1-i])>=.8||maxProgress(am.by[1-i])>=.45)&&supportLoss<=.12){
  reasons.push({id:'protect-with-progress',priority:3,gain:features.nativeDefenseGain,description:'Protects a threatened actor while the unchanged partner retains independent modeled progress.'});
 }
 if(tailwindSwing(y,p,state,pub)&&noLostKO(bm,am)&&features.nativeSupportDelta>=.10&&
    am.ko>=bm.ko-.10&&position.position!=='ahead'){
  reasons.push({id:'restore-speed',priority:1,gain:features.nativeSupportDelta,description:'Creates a sampled partner speed-order swing without discarding a credible current knockout.'});
 }
 if(!reasons.length)return null;
 const chosen=reasons.sort((a,b)=>b.priority-a.priority||b.gain-a.gain)[0];
 return {purpose:chosen.id,priority:chosen.priority,gain:chosen.gain,description:chosen.description,changedSlot:x.slot,actor:x.actor,from:x.move,to:y.move,partner:p.move,features,
  caveat:'Public OTS and illustrative SP conditions only; static board estimates omit actual opposing choices, switches, intervening effects and unmodeled mechanics.'};
}
export function propose(ranked,actual,encode,factory,getPublic,position){
 const n=neighborhood(ranked,actual,encode);
 if(!n.alternatives.length)return {proposal:null,reason:n.reason,considered:0};
 const build=r=>({choice:encode(r.joint),eval:r.eval,facts:factory().joint(r.joint)});
 // Factory is memoized by the caller; candidate facts share the same public model.
 const base=build(n.base),state=factory().state,pub=getPublic(),candidates=[];
 for(const r of n.alternatives){
  const alt=build(r),judgment=assess(base,alt,state,pub,position);
  if(judgment)candidates.push({alternative:alt,judgment});
 }
 candidates.sort((a,b)=>b.judgment.priority-a.judgment.priority||b.judgment.gain-a.judgment.gain||b.alternative.eval.score-a.alternative.eval.score||a.alternative.choice.localeCompare(b.alternative.choice));
 return {proposal:candidates.length?{position,publicState:pub,facts:state,base,...candidates[0],qualifyingCandidates:candidates.map(c=>({choice:c.alternative.choice,purpose:c.judgment.purpose,gain:c.judgment.gain,score:c.alternative.eval.score}))}:null,
  reason:candidates.length?'purpose justified':'no material purpose improvement',considered:n.alternatives.length};
}
