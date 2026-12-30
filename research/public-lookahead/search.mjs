// Research only: no DecisionContext, battle reference, real seed, or real opponent selection.
import {createHash} from 'node:crypto';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {FORMAT_ID} from '../../champions-lab/src/engine/pins.ts';
import {seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint,jointActions} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {positionValue} from '../../champions-lab/src/engine/policy/search.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';

const other=s=>s==='p1'?'p2':'p1';
const zero=()=>({hp:0,atk:0,def:0,spa:0,spd:0,spe:0});
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,canonical(x[k])])):x;
export const stable=x=>JSON.stringify(canonical(x));
const digest=x=>createHash('sha256').update(stable(x)).digest('hex');
const set=(s,own)=>({species:s.species,name:s.name,item:s.item,ability:s.ability,moves:s.moves.slice(),nature:s.nature,gender:s.gender,level:50,evs:own?{...s.evs}:zero()});
const mon=(m,own)=>({species:m.species,baseSpecies:m.baseSpecies,set:set(m.set,own),types:m.types.slice(),hpPct:m.hpPct,
 ...(own?{slot:m.slot,hp:m.hp,maxhp:m.maxhp,stats:m.stats,moves:m.moves,canMega:m.canMega}:{}),
 status:m.status,boosts:m.boosts,volatiles:m.volatiles.slice().sort(),item:m.item,ability:m.ability,fainted:m.fainted,
 active:m.active,position:m.position,activeTurns:m.activeTurns,moveActions:m.moveActions,lastMove:m.lastMove,protectStreak:m.protectStreak,isMega:m.isMega});
const side=(s,own)=>({id:s.id,mons:s.mons.map(m=>mon(m,own)).sort((a,b)=>own?a.slot-b.slot:a.position-b.position),unrevealed:s.unrevealed,aliveCount:s.aliveCount,megaUsed:s.megaUsed,conditions:s.conditions,preview:s.preview.map(s=>set(s,own))});
const legal=v=>jointActions(v,slotActions(v)).map(encodeJoint).sort();
export function projection(v){
 return {turn:v.turn,side:v.side,gameType:v.gameType,me:side(v.me,true),opp:side(v.opp,false),field:v.field,legal:legal(v)};
}
function support(v){
 if(v.turn!==1||v.gameType!=='doubles'||!v.request?.active||v.request.forceSwitch||v.me.mons.length!==4||v.opp.mons.length!==2||v.opp.unrevealed!==2||v.me.aliveCount!==4||v.opp.aliveCount!==4)return false;
 return [v.me,v.opp].every(s=>s.preview.length===6&&new Set(s.preview.map(m=>m.species)).size===6&&s.mons.every(m=>m.set.ability!=='Illusion'&&m.set.ability!=='illusion'&&!m.isMega&&m.hpPct===100&&!m.status)&&s.mons.filter(m=>m.active).length===2);
}
function indexOf(preview,s){const i=preview.findIndex(p=>p.species===s);if(i<0)throw Error('set absent from OTS: '+s);return i;}
function order(indices){return 'team '+indices.map(i=>1+i).join('');}
export function plans(p,dex){
 const my=p.me.preview,opp=p.opp.preview;
 const own=p.me.mons.map(m=>indexOf(my,m.set.species));
 const lead=p.opp.mons.map(m=>indexOf(opp,m.set.species));
 const bench=opp.map((_,i)=>i).filter(i=>!lead.includes(i));
 if(new Set(own).size!==4||new Set(lead).size!==2||bench.length!==4)throw Error('ambiguous selection');
 const assume=makePlayer({type:'heuristic',temperature:0},dex,1).assume;
 return [[bench[0],bench[1]],[bench[2],bench[3]]].map((rest,i)=>({
  ownTeam:my,oppTeam:opp.map(s=>({...s,evs:i===0?assume(s.species,s):{hp:32,atk:0,def:17,spa:0,spd:17,spe:0}})),
  own:order(own),enemy:order([...lead,...rest]),id:i
 }));
}
export function construct(p,plan,seed){
 const b=new PS.Battle({formatid:FORMAT_ID,seed:seedFrom(seed)});
 const enemy=other(p.side);
 for(const s of ['p1','p2'])b.setPlayer(s,{name:s,team:structuredClone(s===p.side?plan.ownTeam:plan.oppTeam)});
 // Submit in fixed side order, not the actual game's submission order.
 for(const s of ['p1','p2'])if(!b.choose(s,s===p.side?plan.own:plan.enemy))throw Error('preview rejected');
 if(b.turn!==1)throw Error('opening not reached');
 return b;
}
function get(p,dex,b,s){
 const assume=makePlayer({type:'heuristic',temperature:0},dex,1).assume;
 return buildView(b,s,assume);
}
function ranked(v,dex,limit){
 const model=buildModel(v,dex);model.positionWeight=POSITION_WEIGHT;
 return [...new Set(new HeuristicPlayer(dex,{temperature:0}).rank(model,slotActions(v)).map(x=>encodeJoint(x.joint)))].slice(0,limit);
}
function submit(b,s,choice){
 if(!b.choose(s,choice))throw Error('choice rejected: '+s+' '+choice+' '+(b.getSide(s).choice.error??''));
}
function finish(b,p,dex,stop){
 for(let guard=0;guard<20&&!b.ended;guard++){
  let progress=false;
  for(const s of ['p1','p2']){
   const side=b.getSide(s),req=side.activeRequest;
   if(!req||req.wait||side.isChoiceDone()||(b.turn>=stop&&!req.forceSwitch))continue;
   const view=get(p,dex,b,s);
   const choice=new HeuristicPlayer(dex,{temperature:0,seed:1}).choose(view);
   submit(b,s,choice);progress=true;
  }
  if(!progress){
   if(b.turn<stop)throw Error('rollout stalled before horizon');
   return;
  }
 }
 if(!b.ended&&(b.turn<stop||b.sides.some(s=>s.activeRequest?.forceSwitch&&!s.activeRequest.wait&&!s.isChoiceDone())))throw Error('rollout guard exceeded');
}
const value=(b,s)=>Math.max(-4,Math.min(4,positionValue(b,s)));
const round=x=>Math.round(x*1e6)/1e6;
const mean=a=>a.reduce((a,b)=>a+b,0)/a.length;
export function propose(v,baseline,dex){
 if(!support(v))return {reason:'unsupported-opening',alternative:null};
 const p=projection(v),root=digest(p),variants=plans(p,dex);
 const ours=[...new Set([baseline,...ranked(v,dex,4)])].slice(0,4);
 if(!p.legal.includes(baseline))return {reason:'baseline-not-in-legal-set',alternative:null,root};
 const scores=Object.fromEntries(ours.map(c=>[c,[]])),traces=[];
 // Every action faces the same hypothetical teams, same enemy choices and same seeds.
 try{
  for(const plan of variants){
   const b=construct(p,plan,root+':'+plan.id+':initial');
   const rebuilt=projection(get(p,dex,b,p.side));
   if(stable(rebuilt)!==stable(p))return {reason:'public-root-mismatch',alternative:null,root,scenario:plan.id,differing:Object.keys(p).filter(k=>stable(p[k])!==stable(rebuilt[k]))};
   const opp=ranked(get(p,dex,b,other(p.side)),dex,2);
   if(opp.length<2)throw Error('fewer than two opponent choices');
   for(let j=0;j<opp.length;j++)for(let sample=0;sample<2;sample++){
    const seed=root+':'+plan.id+':'+sample;
    for(const choice of ours){
     const sim=construct(p,plan,seed);
     if(stable(projection(get(p,dex,sim,p.side)))!==stable(p))throw Error('sample root mismatch');
     for(const s of ['p1','p2'])submit(sim,s,s===p.side?choice:opp[j]);
     finish(sim,p,dex,2);const one=value(sim,p.side);
     finish(sim,p,dex,3);const two=value(sim,p.side);
     scores[choice].push({one:round(one),two:round(two)});
     traces.push({scenario:plan.id,enemy:opp[j],sample,choice,one:round(one),two:round(two),terminal:sim.ended});
    }
   }
  }
 }catch(e){return {reason:'sandbox-rejected',alternative:null,root,error:String(e),completed:traces.length};}
 const evaluate=(c,h)=>{const cells=scores[c].map((x,i)=>x[h]-scores[baseline][i][h]);return {choice:c,mean:round(mean(cells)),worst:round(Math.min(...cells)),positive:cells.filter(x=>x>0.001).length,perScenario:[round(mean(cells.slice(0,4))),round(mean(cells.slice(4,8)))]};};
 const one=ours.slice(1).map(c=>evaluate(c,'one')).sort((a,b)=>b.mean-a.mean);
 const two=ours.slice(1).map(c=>evaluate(c,'two')).sort((a,b)=>b.mean-a.mean);
 const qualified=x=>x.mean>=0.15&&x.worst>=-0.5&&x.positive>=5&&x.perScenario.every(v=>v>0);
 return {reason:two.some(qualified)?'two-turn-consensus':'no-consensus',root,base:{choice:baseline},alternative:two.find(qualified)??null,oneTurn:one.find(qualified)??null,one,two,traces,scenarios:variants.map(v=>({id:v.id,bench:v.enemy,spread:v.oppTeam.map(t=>({species:t.species,evs:t.evs}))}))};
}
