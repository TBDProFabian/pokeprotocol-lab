// Public-only turn-one comparison. Both scoring arms see identical branches.
import {createHash} from 'node:crypto';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {HeuristicPlayer,POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {projection,stable,plans,construct} from '../public-lookahead/search.mjs';
import {assess,qualifies} from '../matchup-role-value/coverage.mjs';
import {roleValue} from './value.mjs';
const other=s=>s==='p1'?'p2':'p1';
function support(v){
 if(v.turn!==1||v.gameType!=='doubles'||!v.request?.active||v.request.forceSwitch||v.me.mons.length!==4||v.opp.mons.length!==2||v.opp.unrevealed!==2||v.me.aliveCount!==4||v.opp.aliveCount!==4)return false;
 return [v.me,v.opp].every(s=>s.preview.length===6&&new Set(s.preview.map(m=>m.species)).size===6&&s.mons.every(m=>m.set.ability.toLowerCase()!=='illusion'&&!m.isMega&&m.hpPct===100&&!m.status)&&s.mons.filter(m=>m.active).length===2);
}
function ranked(v,dex,limit){
 const model=buildModel(v,dex);model.positionWeight=POSITION_WEIGHT;
 return [...new Set(new HeuristicPlayer(dex,{temperature:0}).rank(model,slotActions(v)).map(x=>encodeJoint(x.joint)))].slice(0,limit);
}
function submit(b,s,choice){if(!b.choose(s,choice))throw Error('choice rejected: '+s+' '+choice+' '+(b.getSide(s).choice.error??''));}
function finish(b,dex,assume,stop){
 for(let guard=0;guard<20&&!b.ended;guard++){
  let progress=false;
  for(const s of ['p1','p2']){
   const side=b.getSide(s),req=side.activeRequest;
   if(!req||req.wait||side.isChoiceDone()||(b.turn>=stop&&!req.forceSwitch))continue;
   const choice=new HeuristicPlayer(dex,{temperature:0,seed:1}).choose(buildView(b,s,assume));
   submit(b,s,choice);progress=true;
  }
  if(!progress){if(b.turn<stop)throw Error('rollout stalled');return;}
 }
 if(!b.ended&&(b.turn<stop||b.sides.some(s=>s.activeRequest?.forceSwitch&&!s.activeRequest.wait&&!s.isChoiceDone())))throw Error('rollout guard');
}
export function grid(p,dex){
 const original=plans(p,dex),leads=original[0].enemy.slice(5,7),bench=[1,2,3,4,5,6].filter(i=>!leads.includes(String(i))),out=[];
 for(let i=0;i<bench.length;i++)for(let j=i+1;j<bench.length;j++)for(let profile=0;profile<2;profile++)
  out.push({...original[profile],id:out.length,profile,enemy:'team '+leads+bench[i]+bench[j]});
 return out;
}
export function propose(v,baseline,dex){
 if(!support(v))return {reason:'unsupported-opening',alternative:null,controlAlternative:null};
 const p=projection(v),root=createHash('sha256').update(stable(p)).digest('hex'),worlds=grid(p,dex);
 const ours=[...new Set([baseline,...ranked(v,dex,4)])].slice(0,4);
 if(!p.legal.includes(baseline))return {reason:'baseline-not-in-legal-set',alternative:null,controlAlternative:null,root};
 const assume=makePlayer({type:'heuristic',temperature:0},dex,1).assume;
 const scores=Object.fromEntries(ours.map(c=>[c,[]])),traces=[];
 try{
  for(const plan of worlds){
   const b=construct(p,plan,root+':role:'+plan.id+':initial');
   if(stable(projection(buildView(b,p.side,assume)))!==stable(p))throw Error('public-root-mismatch '+plan.id);
   const enemies=ranked(buildView(b,other(p.side),assume),dex,2);
   if(enemies.length!==2)throw Error('fewer than two opposing choices');
   for(const enemy of enemies)for(let sample=0;sample<2;sample++){
    const seed=root+':role:'+plan.id+':'+sample;
    for(const choice of ours){
     const sim=construct(p,plan,seed);
     if(stable(projection(buildView(sim,p.side,assume)))!==stable(p))throw Error('sample root mismatch');
     for(const s of ['p1','p2'])submit(sim,s,s===p.side?choice:enemy);
     finish(sim,dex,assume,3);
     const value=roleValue(sim,p.side,dex);
     const rec={world:plan.id,enemy,sample,choice,...value,terminal:sim.ended};
     scores[choice].push(rec);traces.push(rec);
    }
   }
  }
 }catch(e){return {reason:'sandbox-rejected',alternative:null,controlAlternative:null,root,error:String(e),completed:traces.length};}
 const rank=field=>ours.slice(1).map(c=>assess(scores[c],scores[baseline],c,field)).sort((a,b)=>b.mean-a.mean||a.choice.localeCompare(b.choice));
 const control=rank('role'),supportRanks=rank('support'),controlAlternative=control.find(qualifies)??null,alternative=supportRanks.find(qualifies)??null;
 return {reason:alternative?'support-consensus':controlAlternative?'role-only-consensus':'no-consensus',root,base:{choice:baseline},alternative,controlAlternative,control,support:supportRanks,traces,
  scenarios:worlds.map(w=>({id:w.id,profile:w.profile,selection:w.enemy}))};
}
