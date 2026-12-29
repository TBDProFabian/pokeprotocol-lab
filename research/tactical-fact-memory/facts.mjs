// Research capture only. All inputs are the decision-time View, ranked legal joints and
// the pinned native evaluator. Opponent SP scenarios are legal examples, NOT true spreads,
// exact physical bounds, or calibrated probabilities. Damage assumes the indicated target
// stays, the hit is attempted, normally rolls, and no intervening board changes.
import assert from 'node:assert/strict';
const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const scenarios={
 assumed:null,
 frail:{hp:0,atk:32,def:0,spa:32,spd:0,spe:2},
 physicalBulk:{hp:32,atk:0,def:32,spa:0,spd:2,spe:0},
 specialBulk:{hp:32,atk:0,def:2,spa:0,spd:32,spe:0},
 fast:{hp:0,atk:32,def:0,spa:2,spd:0,spe:32},
 slow:{hp:2,atk:32,def:0,spa:32,spd:0,spe:0},
};
const scenarioView=(v,sp)=>({...v,opp:{...v.opp,mons:v.opp.mons.map(m=>({...m,set:{...m.set,evs:{...sp}}}))}});
const safe=x=>Number.isFinite(x)?x:null;
const cmp=(a,b)=>a===b?0:a<b?-1:1;
const acc=m=>m.accuracy===true?1:m.accuracy/100;
const roles={
 blizzard:'spread',hypervoice:'spread',shadowball:'attack',closecombat:'attack',dracometeor:'attack',
 gunkshot:'attack',highhorsepower:'attack',kowtowcleave:'attack',moonblast:'attack',woodhammer:'attack',
 grassyglide:'conditional-priority',suckerpunch:'conditional-priority',fakeout:'disrupt',protect:'protect',
 tailwind:'speed-control',auroraveil:'screen',calmmind:'setup',swordsdance:'setup',
};
export const role=a=>a.kind==='move'?roles[a.id]??'unknown':a.kind;
const conditional=new Set(['fakeout','suckerpunch','grassyglide','auroraveil']);
const damageRole=r=>['attack','spread','conditional-priority','disrupt'].includes(r);
export const isDamageRole=damageRole;
const timers=(v,k)=>Object.hasOwn(v.conditions,k)?{active:true,remaining:v.conditions[k]||null}:{active:false,remaining:0};
const status=m=>({hp:m.view.hpPct,status:m.view.status,protectStreak:m.view.protectStreak,boosts:Object.entries(m.view.boosts).filter(([,v])=>v).sort(),volatiles:m.view.volatiles.slice().sort(),item:id(m.item),ability:id(m.ability)});
export function makeFacts(view,dex,ops){
 // Fail closed on accidental private opponent inputs. Native OTS contains assumed SP in set.evs only.
 assert(view.opp.mons.every(m=>m.evsKnown===false&&m.stats===undefined&&m.hp===undefined&&m.maxhp===undefined),'private opponent view fields');
 const models=Object.fromEntries(Object.entries(scenarios).map(([k,sp])=>[k,ops.buildModel(sp?scenarioView(view,sp):view,dex)])),base=models.assumed;
 const ownActive=base.me.filter(Boolean),oppActive=base.opp.filter(Boolean);
 // The floor/ceiling speed scenarios vary SP 0 versus 32 with observed Nature;
 // potential Mega forms included. This is a model-based envelope, not a guarantee.
 const speed=(side,slot)=>{
  const m=base[side][slot];if(!m)return null;
  const vals=[];
  for(const k of side==='me'?['assumed']:['slow','fast']){
   const x=models[k][side][slot];
   vals.push(ops.effSpeed(models[k],x,false));
   if(side==='opp'&&x.megaSpecies)vals.push(ops.effSpeed(models[k],x,true));
  }
  return {assumed:ops.effSpeed(base,m,false),low:Math.min(...vals),high:Math.max(...vals),possibleMega:!!m.megaSpecies,source:side==='me'?'own-visible-state-model':'OTS-and-SP-scenarios'};
 };
 const meSpeeds=base.me.map((_,i)=>speed('me',i)),oppSpeeds=base.opp.map((_,i)=>speed('opp',i));
 const order=(slot,foe)=>{
  const a=meSpeeds[slot],b=oppSpeeds[foe];
  if(!a||!b)return null;
  const tr=base.trickRoom;
  const sign=tr?-1:1;
  const ds=[sign*(a.low-b.low),sign*(a.low-b.high),sign*(a.high-b.low),sign*(a.high-b.high)];
  return {marginLow:Math.min(...ds),marginHigh:Math.max(...ds),relation:Math.min(...ds)>0?'before':Math.max(...ds)<0?'after':'uncertain'};
 };
 const targetSlots=(a,move)=>{
  if(move.category==='Status')return [];
  if(a.target>0)return base.opp[a.target-1]?[['opp',a.target-1]]:[];
  if(a.target<0)return base.me[-a.target-1]?[['me',-a.target-1]]:[];
  if(move.spread){const xs=base.opp.flatMap((m,i)=>m?[['opp',i]]:[]);if(move.target==='allAdjacent'&&base.me[1-a.slot])xs.push(['me',1-a.slot]);return xs;}
  return [];
 };
 const roll=(model,att,d,move,{singleTarget=false,attMega=false,defMega=false}={})=>{
  const r=ops.dmg(model,att,move,d,{singleTarget,attMega,defMega}),blocked=ops.priorityBlocked(model,att,d,move);
  assert(r.rolls.length&&r.rolls.every(x=>Number.isFinite(x)&&x>=0));
  return {min:r.min,max:r.max,hp:r.defenderHP,maxHP:r.defenderMaxHP,koOnHit:r.koChance,accuracy:acc(move),priorityBlocked:blocked,
    // This is calculator output, not a real KO probability (no turn-order, sash, Protect, redirect, crit etc).
    koIfAttempted:blocked?0:r.koChance*acc(move),rolls:r.rolls.slice()};
 };
 const potentialRisk=(slot)=>{
  const d=base.me[slot];if(!d)return [];
  const risks=[];
  for(const foe of [0,1]){
   const j=base.opp[foe];if(!j)continue;
   for(const mv of j.moves){
    if(mv.category==='Status')continue;
    // OTS move candidate, not prediction of what the opponent actually selects.
    if(mv.target==='self'||mv.target==='adjacentAlly')continue;
    const hypotheses=[];
    for(const k of ['assumed','slow','fast']){
     const model=models[k],a=model.opp[foe],b=model.me[slot];
     for(const mega of a.megaSpecies?[false,true]:[false]){
      const r=roll(model,a,b,mv,{attMega:mega,singleTarget:mv.spread&&(mv.target==='allAdjacent'?ownActive.length+oppActive.length-1:ownActive.length)===1});
      // Drops damage rolls from threat summary, retains conditional extrema with provenance.
      hypotheses.push({scenario:k,mega,min:r.min,max:r.max,hp:r.hp,koIfAttempted:r.koIfAttempted,priorityBlocked:r.priorityBlocked});
     }
    }
    risks.push({foe,move:mv.id,category:mv.category,priority:ops.movePriority(base,j,mv),conditional:conditional.has(mv.id)||!!mv.multihit||mv.flags.includes('charge'),hypotheses});
   }
  }
  return risks;
 };
 // This applies to all candidate actions; order relative to other priorities is separate.
 const risk=[potentialRisk(0),potentialRisk(1)];
 const aggregateRisk=slot=>Math.max(0,...risk[slot].flatMap(x=>x.hypotheses.map(h=>h.koIfAttempted)));
 function joint(joint){
  assert(joint.length===2&&joint.every(a=>a.kind==='move'&&!a.mega));
  const actions=joint.map(a=>{
   const mon=base.me[a.slot],move=dex.getMove(a.id);assert(mon&&move&&role(a)!=='unknown');
   const targets=targetSlots(a,move);
   const damage=targets.map(([side,slot])=>{
    const d=base[side][slot];const ks=side==='me'?['assumed']:['assumed','frail',move.category==='Physical'?'physicalBulk':'specialBulk'];
    const hypotheses=[];
    for(const k of ks){
     const model=models[k],att=model.me[a.slot],def=model[side][slot];
     for(const mega of side==='opp'&&def.megaSpecies?[false,true]:[false]){
      const r=roll(model,att,def,move,{singleTarget:move.spread&&targets.length===1,defMega:mega});
      hypotheses.push({scenario:k,mega,...r});
     }
    }
    return {side,slot,species:id(d.species),hpPct:d.view.hpPct,assumption:'calculated; opponent HP rounded, SP assumed',conditionalTargetSurvival:['focussash','sturdy','disguise','iceface'].includes(d.item)||['sturdy','disguise','iceface'].includes(d.ability)||d.view.volatiles.includes('substitute'),hypotheses};
   });
   return {slot:a.slot,actor:id(mon.species),move:move.id,role:role(a),nativeTarget:a.target,priority:ops.movePriority(base,mon,move),accuracy:acc(move),
    conditional:conditional.has(move.id)||!!move.multihit||move.flags.includes('charge'),own:status(mon),speed:meSpeeds[a.slot],
    order:oppSpeeds.map((_,x)=>order(a.slot,x)),riskMaxConditionalKO:aggregateRisk(a.slot),damage};
  });
  // Combined independent damage conditional on both attacks being attempted on unchanged target.
  // A joint probability in this toy model is NOT a prediction of the opponent staying/unprotected etc.
  const combo=[];
  for(const i of [0,1]){
   const hits=actions.map(a=>a.damage.find(d=>d.side==='opp'&&d.slot===i));
   if(hits.every(Boolean)){
    const a=hits[0].hypotheses.find(h=>h.scenario==='assumed'&&!h.mega),b=hits[1].hypotheses.find(h=>h.scenario==='assumed'&&!h.mega);
    if(a.hp===b.hp){combo.push({slot:i,hp:a.hp,conditionalKO:ops.comboKO(a.rolls,a.priorityBlocked?0:a.accuracy,b.rolls,b.priorityBlocked?0:b.accuracy,a.hp),assumption:'independent base-form assumed rolls, not actual turn outcome'});}
   }
  }
  return {actions,combo};
 }
 return {state:{turn:view.turn,lead:view.me.aliveCount-view.opp.aliveCount,ownTailwind:timers(view.me,'tailwind'),oppTailwind:timers(view.opp,'tailwind'),
  trickRoom:view.field.trickRoom,weather:view.field.weather,terrain:view.field.terrain,gravity:view.field.gravity,
  ownConditions:view.me.conditions,oppConditions:view.opp.conditions,oppActive:base.opp.map((m,i)=>m&&({...status(m),species:id(m.species),speed:oppSpeeds[i],possibleMega:!!m.megaSpecies,movePriorities:m.moves.map(x=>({id:x.id,priority:ops.movePriority(base,m,x)}))})),
  risk,assumption:'All opposing SP sampled from OTS; calculator estimates conditional on model, normal rolls and static board. Speed estimates include both potential opponent Mega forms.'},joint};
}
export function isolatedAlternatives(ranked,actual,encode){
 const base=ranked.find(x=>encode(x.joint)===actual);
 if(!base||base.joint.length!==2||base.joint.some(a=>a.kind!=='move'||a.mega||role(a)==='unknown'))return null;
 const good=ranked.filter(x=>x.joint.length===2&&x.joint.every(a=>a.kind==='move'&&!a.mega&&role(a)!=='unknown')&&
  x.joint.filter((a,i)=>encode([a])!==encode([base.joint[i]])).length===1&&x.eval.score>=base.eval.score-.35);
 const select=fn=>good.map(x=>({x,v:fn(x.eval)})).filter(x=>x.v>fn(base.eval)+.005)
  .sort((a,b)=>b.v-a.v||encode(a.x.joint).localeCompare(encode(b.x.joint)))[0]?.x??base;
 const P=select(e=>e.score+.30*e.offense-.35*Math.max(0,e.support)),S=select(e=>e.score-.35*e.defense);
 return P===base&&S===base?null:{base,P,S};
}
