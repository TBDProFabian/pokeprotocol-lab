// ONLY callable on an independently reconstructed hypothetical world.
// Pairwise direct offensive answer potential, not a prediction of actual moves.
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {buildModel,dmg,hitStats,pFirst,priorityBlocked,chargeNow} from '../../champions-lab/src/engine/policy/model.ts';
import {positionValue} from '../../champions-lab/src/engine/policy/search.ts';
import {coverage,round} from '../matchup-role-value/coverage.mjs';
import {availability} from './availability.mjs';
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
export function roleValue(b,s,dex){
 const material=Math.max(-4,Math.min(4,positionValue(b,s)));
 if(b.ended)return {material,role:material,coverageDelta:0,own:null,opponent:null};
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
 const ab=a.map(()=>Array(c.length).fill(0)),ba=c.map(()=>Array(a.length).fill(0));
 for(let i=0;i<a.length;i++)for(let j=0;j<c.length;j++)[ab[i][j],ba[j][i]]=pair(own,opp,dex,a[i],c[j]);
 const u=coverage(ab,a.map(x=>x.species),c.map(x=>x.species)),v=coverage(ba,c.map(x=>x.species),a.map(x=>x.species));
 const delta=round(u.value-v.value);
 return {material:round(material),role:round(Math.max(-4,Math.min(4,material+0.6*delta))),coverageDelta:delta,own:u,opponent:v,availability:{own:ownPool.summary,opponent:oppPool.summary}};
}
