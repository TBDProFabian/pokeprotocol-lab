// ONLY callable on an independently reconstructed hypothetical world.
// Pairwise direct offensive answer potential, not a prediction of actual moves.
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {buildModel,dmg,hitStats,pFirst,priorityBlocked,chargeNow} from '../../champions-lab/src/engine/policy/model.ts';
import {positionValue} from '../../champions-lab/src/engine/policy/search.ts';
import {coverage,round} from '../matchup-role-value/coverage.mjs';
import {availability} from '../actor-dependency/availability.mjs';
import {slotActions} from '../../champions-lab/src/engine/policy/actions.ts';
import {effectAvailable,option,bestOption} from './option.mjs';
const other=s=>s==='p1'?'p2':'p1';
const restricted=new Set(['fakeout','firstimpression','suckerpunch','upperhand','counter','mirrorcoat','metalburst','comeuppance','endeavor','finalgambit','explosion','selfdestruct','mistyexplosion','fissure','sheercold','horndrill','guillotine','lastrespects','ragefist','beatup','fling','naturalgift','present','trumpcard','spitup','belch','poltergeist','synchronoise','focuspunch','pursuit','shelltrap','snore','dreameater','terrainpulse','weatherball','storedpower','powertrip','electroball','gyroball']);
const direct=m=>m.category!=='Status'&&m.basePower>0&&!restricted.has(m.id)&&!m.flags.includes('recharge')&&!m.flags.includes('charge')&&['normal','any','adjacentFoe','allAdjacentFoes','allAdjacent','randomNormal'].includes(m.target);
function moves(m,view,model,def){
 const known=new Map(view.moves.map(x=>[x.id,x]));
 return m.moves.filter(x=>direct(x)&&known.has(x.id)&&known.get(x.id).pp>0&&!priorityBlocked(model,m,def,x));
}
function pair(v,u,dex,att,def){
 // Treat the possible future pair as present simultaneously, with current forms,
 // status and SP. No hypothetical Mega or partner synergy is invented.
 const a={...att,active:true,position:0,canMega:false},b={...def,active:true,position:0,canMega:false};
 const m=buildModel({...v,me:{...v.me,mons:[a]},opp:{...u.me,mons:[b],megaUsed:true}},dex);
 const x=m.me[0],y=m.opp[0];
 y.stats=b.stats; // exact only for this synthetic world
 const rates=(attacker,target,original,singleTarget)=>moves(attacker,original,m,target).map(move=>{
  const rate=hitStats(dmg(m,attacker,move,target,{singleTarget}),move);
  if(!Number.isFinite(rate.frac)||!Number.isFinite(rate.ko))throw Error('non-finite matchup estimate');
  return {move,frac:rate.frac,ko:rate.ko};
 });
 const offense=rates(x,y,a,u.me.aliveCount===1),retaliation=rates(y,x,b,v.me.aliveCount===1);
 const answer=(own,enemy,user,foe)=>{
  let best=0;
  for(const hit of own){
   const danger=Math.max(0,...enemy.map(r=>r.ko*(1-pFirst(m,user,hit.move,false,foe,r.move,false))));
   // Some value remains for future favorable positioning, but retaliation
   // risk reduces a threat answer that may faint before acting.
   let strength=(0.65*hit.frac+0.35*hit.ko)*(1-0.65*danger);
   if(['slp','frz'].includes(user.view.status))strength*=0.5;
   best=Math.max(best,strength);
  }
  return Math.max(0,Math.min(1,best));
 };
 return [answer(offense,retaliation,x,y),answer(retaliation,offense,y,x)];
}
function coverageOf(own,opp,dex,a,c){
 const ab=a.map(()=>Array(c.length).fill(0)),ba=c.map(()=>Array(a.length).fill(0));
 for(let i=0;i<a.length;i++)for(let j=0;j<c.length;j++)[ab[i][j],ba[j][i]]=pair(own,opp,dex,a[i],c[j]);
 const u=coverage(ab,a.map(x=>x.species),c.map(x=>x.species)),v=coverage(ba,c.map(x=>x.species),a.map(x=>x.species));
 return {u,v,delta:round(u.value-v.value)};
}
function opportunities(own,opp,dex,a,c,base){
 if(!own.request?.active||own.request.forceSwitch||own.request.wait)return {options:[],best:null,value:0};
 const model=buildModel({...own,opp:opp.me},dex);
 // All "real" stats below belong to an independently reconstructed world.
 for(const m of model.opp.filter(Boolean)){const observed=opp.me.mons.find(x=>x.active&&x.position===m.pos);if(observed?.stats)m.stats=observed.stats;}
 const ownActs=slotActions(own),oppActs=opp.request?.active&&!opp.request.forceSwitch&&!opp.request.wait?slotActions(opp):[];
 const options=[],gains=new Map(),allowed=new Set(a.map(x=>x.slot));
 for(let i=0;i<ownActs.length;i++){
  const setter=model.me[i];if(!setter||!allowed.has(setter.view.slot))continue;
  for(const action of ownActs[i]){
   if(action.kind!=='move'||action.mega||!effectAvailable(action.id,own.me.conditions,own.field.weather))continue;
   const move=dex.getMove(action.id);if(!move)throw Error('missing support move');
   if(!gains.has(action.id)){
    const hypothetical={...own,me:{...own.me,conditions:{...own.me.conditions,[action.id]:1}}};
    gains.set(action.id,round(coverageOf(hypothetical,opp,dex,a,c).delta-base));
   }
   const risks=[];
   for(let j=0;j<oppActs.length;j++){
    const threat=model.opp[j];if(!threat)continue;
    let max=0;
    for(const attack of oppActs[j]){
     if(attack.kind!=='move')continue;
     const x=dex.getMove(attack.id);if(!x||!direct(x)||priorityBlocked(model,threat,setter,x))continue;
     if(attack.target!==setter.pos+1&&!['allAdjacentFoes','allAdjacent','randomNormal'].includes(x.target))continue;
     const chance=hitStats(dmg(model,threat,x,setter,{attMega:attack.mega,singleTarget:model.me.filter(Boolean).length===1}),x).ko;
     if(!Number.isFinite(chance))throw Error('non-finite support risk');
     max=Math.max(max,chance*(1-pFirst(model,setter,move,false,threat,x,attack.mega)));
    }
    risks.push(max);
   }
   options.push({move:action.id,species:setter.species,slot:setter.view.slot,risks:risks.map(round),...option(gains.get(action.id),risks,setter.view.status)});
  }
 }
 const best=bestOption(options);return {options,best,value:best?.value??0};
}
export function roleValue(b,s,dex){
 const material=Math.max(-4,Math.min(4,positionValue(b,s)));
 if(b.ended)return {material,role:material,support:material,coverageDelta:0,own:null,opponent:null,supportDelta:0,supportOptions:null};
 const own=buildView(b,s),opp=buildView(b,other(s));
 // Reconcile flags against native state in this independently generated world.
 // No real battle reference is ever accepted by the search caller.
 const pool=(view,sid)=>{
  const native=b.getSide(sid).pokemon;
  const checked=view.me.mons.map(m=>{
   const p=native[m.slot];if(!p)throw Error('native slot missing');
   if(!m.fainted&&m.hp>0){
    for(const key of ['commanding','commanded'])if(m.volatiles.includes(key)!==!!p.volatiles[key])throw Error('public/native dependency mismatch');
   }
   return {...m,illusion:!!p.illusion,transformed:!!p.transformed};
  });
  const summary=availability(checked);
  if(summary.alive!==view.me.aliveCount)throw Error('alive count mismatch');
  const slots=new Set(summary.available.map(x=>x.slot));
  return {summary,mons:checked.filter(x=>slots.has(x.slot))};
 };
 const ownPool=pool(own,s),oppPool=pool(opp,other(s)),a=ownPool.mons,c=oppPool.mons;
 if(!a.length||!c.length)throw Error('nonterminal empty available pool');
 // The native material value still includes every living Pokemon, including
 // latent ones. The direct-answer matrix excludes the coupled passenger
 // as both attacker and target. The host's actual current boosts remain.
 const {u,v,delta}=coverageOf(own,opp,dex,a,c);
 const ours=opportunities(own,opp,dex,a,c,delta),theirs=opportunities(opp,own,dex,c,a,-delta);
 const supportDelta=round(ours.value-theirs.value);
 return {material:round(material),role:round(Math.max(-4,Math.min(4,material+0.6*delta))),
  support:round(Math.max(-4,Math.min(4,material+0.6*delta+0.3*supportDelta))),coverageDelta:delta,own:u,opponent:v,
  availability:{own:ownPool.summary,opponent:oppPool.summary},supportDelta,supportOptions:{own:ours,opponent:theirs}};
}
