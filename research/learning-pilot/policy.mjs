// Public view only. No simulator object, actual enemy choice, seed or private reserve data.
import assert from 'node:assert/strict';
import {buildModel,dmg,hitStats,pFirst,priorityBlocked} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {solve} from '../decision-tools/tools.mjs';
const clean=x=>x.replaceAll(' ','');
const norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const guard=new Set(['protect','detect','spikyshield','kingsshield','banefulbunker']);
const direct=m=>m&&m.category!=='Status'&&m.basePower>0&&
 !['counter','mirrorcoat','explosion','selfdestruct','fakeout','firstimpression','suckerpunch','electroshot','focuspunch','finalgambit'].includes(m.id)
 &&!m.flags.includes('charge')&&!m.flags.includes('recharge');
const clamp=x=>Math.max(0,Math.min(1,x));
const finite=x=>Number.isFinite(x)?clamp(x):0;
function hit(m,a,x,b){
 if(!direct(x)||priorityBlocked(m,a,b,x))return {ko:0,frac:0};
 const h=hitStats(dmg(m,a,x,b,{singleTarget:(m.me.includes(a)?m.opp:m.me).filter(Boolean).length===1}),x);
 return {ko:finite(h.ko),frac:finite(h.frac)};
}
function prepare(v,dex){
 const m=buildModel(v,dex);m.positionWeight=POSITION_WEIGHT;
 const active=m.me.map((a,i)=>a&&{a,i}).filter(Boolean);
 const threats=active.map(({a})=>m.opp.filter(Boolean).flatMap(b=>b.moves.filter(direct).map(x=>({b,x,...hit(m,b,x,a)}))));
 const phase=v.me.aliveCount<=2&&v.opp.aliveCount<=2?'finish':v.me.aliveCount<v.opp.aliveCount?'behind':'position';
 const goal=phase==='finish'?'close':phase==='behind'?'trade':threats.some(t=>t.some(h=>h.ko>=.5))?'survive':'pressure';
 const feature=choice=>{
  const parts=choice.split(/, */);
  const hits=new Map(),safe=[],damage=[],roles=[];
  for(const [j,{a,i}] of active.entries()){
   const part=parts[i]||'',match=part.match(/^move (\d+)(?: (-?\d+))?/);
   const id=match?norm(v.request.active[i]?.moves[Number(match[1])-1]?.id):'';
   const move=id?dex.getMove(id):null;
   const defending=guard.has(id),swapping=part.startsWith('switch ');
   const role=swapping?'switch':defending?'guard':move?.category==='Status'?'support':'attack';
   roles.push(role);
   let risk=0;
   for(const h of threats[j]){
    const early=move&&direct(move)?finite(pFirst(m,a,move,part.includes('mega'),h.b,h.x,false)):0;
    risk=Math.max(risk,(.8*h.ko+.2*h.frac)*(1-.45*early));
   }
   safe.push(defending?(a.view.protectStreak?-.25:.88*risk):swapping?.18*risk:0);
   damage.push(risk);
   if(!direct(move))continue;
   const spread=['allAdjacent','allAdjacentFoes'].includes(move.target);
   for(const b of m.opp.filter(Boolean)){
    if(!spread&&Number(match[2])!==b.pos+1)continue;
    const h=hit(m,a,move,b);
    hits.set(b.pos,(hits.get(b.pos)||0)+.60*h.frac+.40*h.ko);
   }
  }
  return {roles,safe,damage,offense:[...hits.values()].reduce((t,x)=>t+clamp(x),0)};
 };
 return {m,phase,goal,feature};
}
function contrast(a,b){
 const count=(r,k)=>r.roles.filter(x=>x===k).length;
 for(const k of ['switch','guard','support']){
  const delta=count(b,k)-count(a,k);
  if(delta)return (delta>0?'add-':'drop-')+k;
 }
 return 'reassign';
}
export function options(v,dex,base,profile='normal'){
 const {m,phase,goal,feature}=prepare(v,dex);
 const ranked=new HeuristicPlayer(dex,{temperature:0}).rank(m,slotActions(v)).map(r=>encodeJoint(r.joint));
 const choices=[base];
 for(const x of ranked){
  if(!choices.some(c=>clean(c)===clean(x)))choices.push(x);
  if(choices.length===4)break;
 }
 const features=choices.map(feature),ref=features[0];
 const candidates=features.map((f,i)=>{
  const offense=f.offense-ref.offense,defense=[0,1].map(k=>(f.safe[k]||0)-(ref.safe[k]||0));
  const kind=contrast(ref,f);
  const value=defense.map(d=>.54*offense+.46*d-.045*i);
  if(f.safe.length===1)value[1]=value[0];
  return {choice:choices[i],kind,phase,goal,value,offense,defense,rank:i};
 });
 if(profile==='noSolver'){
  const best=candidates.slice(1).sort((a,b)=>Math.min(...b.value)-Math.min(...a.value))[0];
  if(!best)return {goal,phase,choice:base};
  const margin=Math.min(...best.value);
  return {...best,margin,prefer:margin>.025};
 }
 const result=solve([candidates.map(x=>x.value)]);
 const best=candidates.slice(1).sort((a,b)=>result.weights[b.rank]-result.weights[a.rank]||
   Math.min(...b.value)-Math.min(...a.value)||a.rank-b.rank)[0];
 if(!best)return {goal,phase,choice:base};
 const margin=Math.min(...best.value);
 assert(Number.isFinite(margin));
 return {...best,margin,confidence:result.weights[best.rank],converged:result.converged,
  prefer:result.converged&&result.weights[best.rank]>.55&&margin>.025};
}
