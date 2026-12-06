// Discovery campaign 03. Rerank historical sets on the corrected engine, then evolve and validate.
import fs from 'node:fs';
import {assessSet} from './discovery_usage_gate.ts';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {validateTeam,exportTeam} from '../src/engine/sets.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {runBattles} from '../src/engine/runner.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
const out='../reports/discovery-v3', cp=out+'/checkpoint.json';
fs.mkdirSync(out,{recursive:true});
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const cert=read('../reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
const prior=read('../prior-discovery/reports/discovery-v2/checkpoint.json');
const priorField=read('../prior-discovery/reports/discovery-v2/field.json');
const priorCert=read('../prior-discovery/reports/md/migration-certification.json');
assert(priorCert.passed&&priorCert.format===FORMAT_ID&&prior.fingerprint===priorCert.fingerprint);
assert(prior.campaign==='v2'&&prior.generation===12&&prior.population.length>=4);
const usage=read('../reports/discovery-usage/usage.json');
const admitted=read('../reports/discovery-usage/active.json');
assert.equal(usage.threshold,admitted.threshold);
const field=read('../data/md/synthetic-seeds.json'),fixed=field.teams;
const dex=loadDex(), sd=PS.Dex.forFormat(FORMAT_ID);
const pool=admitted.active.map(x=>x.set);
assert(new Set(pool.map(s=>sd.species.get(s.species).baseSpecies)).size>=6,'usage evidence admits fewer than six distinct species');
const roster=t=>t.sets.map(s=>sd.species.get(s.species).baseSpecies).sort().join('/');
function coherent(s){const item=sd.items.get(s.item).id, ms=s.moves.map(m=>sd.moves.get(m)), attacks=ms.filter(m=>m.category!=='Status');return !(item==='choicespecs'&&attacks.length&&attacks.every(m=>m.category==='Physical'))&&!(item==='choiceband'&&attacks.length&&attacks.every(m=>m.category==='Special'))&&!(['choiceband','choicespecs','choicescarf'].includes(item)&&ms.some(m=>m.id==='lastresort')&&!ms.some(m=>['trick','switcheroo'].includes(m.id)));}
const signature=t=>JSON.stringify(t.sets.map(s=>[s.species,s.item,s.ability,s.nature,s.evs,[...s.moves].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const legal=sets=>sets.length===6&&new Set(sets.map(s=>sd.species.get(s.species).baseSpecies)).size===6&&new Set(sets.filter(s=>s.item).map(s=>s.item)).size===sets.filter(s=>s.item).length&&sets.every(s=>s.moves.length===4&&new Set(s.moves).size===4&&Object.values(s.evs).reduce((a,b)=>a+b,0)===66&&Object.values(s.evs).every(v=>Number.isInteger(v)&&v>=0&&v<=32)&&(!['assaultvest','choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id)||s.moves.every(m=>sd.moves.get(m).category!=='Status')))&&sets.every(coherent)&&validateTeam(sets).ok;
const candidateLegal=sets=>legal(sets)&&sets.every(set=>assessSet(set,usage,move=>dex.getMove(move)).status==='active');
const campaign='v3';
let state=fs.existsSync(cp)?read(cp):{campaign,fingerprint:cert.fingerprint,generation:0,battles:0,population:[],history:[]};
assert(state.campaign===campaign&&state.fingerprint===cert.fingerprint,'checkpoint input mismatch; reset deliberately');
const maxGen=6;
assert(Number.isInteger(state.generation)&&state.generation>=0&&state.generation<=maxGen);
const save=(p,v)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p+'.tmp',JSON.stringify(v,null,2)+'\n');fs.renameSync(p+'.tmp',p);};
const archived=prior.population.filter(t=>candidateLegal(t.sets));
const starters=[...archived,...fixed.filter(t=>!t.holdout&&candidateLegal(t.sets))];
const starterRng=rng(hash32('discovery-measured-starters'));
const starterSignatures=new Set(starters.map(signature));
for(let attempt=0;attempt<3000&&starters.length<8;attempt++){
 const sets=[];
 for(let slot=0;slot<6;slot++)sets.push(pool[Math.floor(starterRng()*pool.length)]);
 const candidate={id:'usage-seed-'+attempt,sets:structuredClone(sets)};
 const id=signature(candidate);
 if(starterSignatures.has(id)||!candidateLegal(candidate.sets))continue;
 starters.push(candidate);starterSignatures.add(id);
}
assert(starters.length>=8,'too few legal usage-screened starters; inspect the quarantine findings');
save(out+'/source.json',{sourceRun:47373793017,sourceCampaign:prior.campaign,sourceGeneration:prior.generation,
 oldFingerprint:prior.fingerprint,currentFingerprint:cert.fingerprint,starterCount:starters.length,
 scope:'Historical sets only; scores and checkpoints are recomputed under the new engine.'});
// The new holdout is built before any candidate evaluation using reference opponents only.
const hr=rng(hash32('md-discovery-v3-new-holdout')),hold=[];
const rosterSet=team=>new Set(team.sets.map(set=>sd.species.get(set.species).baseSpecies));
const overlaps=(a,b)=>[...rosterSet(a)].filter(name=>rosterSet(b).has(name)).length;
for(let i=0;i<6;i++){
 let accepted=false;
 for(let attempt=0;attempt<3000&&!accepted;attempt++){
  const original=fixed[(i*2+attempt)%fixed.length];
  const candidate={id:'v3-holdout-'+i,archetype:original.archetype,sets:structuredClone(original.sets)};
  const slots=new Set();
  while(slots.size<3)slots.add(Math.floor(hr()*6));
  for(const slot of slots){
   const donor=fixed[Math.floor(hr()*fixed.length)];
   candidate.sets[slot]=structuredClone(donor.sets[Math.floor(hr()*6)]);
  }
  if(!legal(candidate.sets)||[...fixed,...priorField.holdout,...hold].some(team=>overlaps(team,candidate)>4))continue;
  hold.push(candidate);accepted=true;
 }
 assert(accepted,'could not create distinct holdout roster '+i);
}
save(out+'/field.json',{training:fixed,priorHoldout:priorField.holdout,holdout:hold,
 scope:'Fresh synthetic holdout, at least two species different from every comparison roster; frozen before selection.'});
const items=dex.data.items.filter(i=>!i.megaStone).map(i=>i.name);
const natures=['Adamant','Modest','Jolly','Timid','Bold','Calm','Impish','Careful','Brave','Quiet','Relaxed','Sassy'];
async function evaluate(pop, opponents, n, phase, weighted){
 const jobs=[],pairs=[];
 for(const a of pop)for(const b of opponents){
  const start=jobs.length;
  for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},keepLog:i<2,seed:'md-evolution|'+campaign+'|'+phase+'|'+b.id+'|'+Math.floor(i/2)});}
  pairs.push({a:a.id,b:b.id,archetype:b.archetype,start,n});
 }
 const results=await runBattles(jobs,{workers:2});
 assert.equal(results.length,jobs.length);assert(results.every(Boolean));
 const replays=[];for(let i=0;i<results.length;i++)if(results[i].endedBy==='turncap'){const job=jobs[i],a=makePlayer(job.p1Player,dex,hash32(job.seed+'|p1'),undefined),b=makePlayer(job.p2Player,dex,hash32(job.seed+'|p2'),undefined);const x=playBattle({p1:job.p1,p2:job.p2,players:[a.player,b.player],seed:job.seed,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});replays.push({id:job.id,seed:job.seed,extended:x});results[i]={...x,id:job.id};}save(out+'/'+phase+'-cap-replays.json',replays);
 const rows=pairs.map(p=>{let w=0,l=0,t=0;const brought=Array(6).fill(0),broughtWins=Array(6).fill(0),leads=Array(6).fill(0),sampledMoves={},sampledGames={n:0};for(let i=0;i<p.n;i++){const x=results[p.start+i],side=i%2?'p2':'p1';assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid battle; no checkpoint advancement');if(x.winner===side)w++;else if(x.winner)l++;else t++;for(const k of x[side].brought){brought[k]++;if(x.winner===side)broughtWins[k]++;}for(const k of x[side].leads)leads[k]++;if(i<2&&x.log){sampledGames.n++;for(const line of x.log){const parts=line.split('|');if(parts[1]==='move'&&parts[2]?.startsWith(side)){const m=parts[3];sampledMoves[m]=(sampledMoves[m]||0)+1;}}}}return {...p,w,l,t,brought,broughtWins,leads,sampledMoves,sampledGames:sampledGames.n,rate:(w+.5*t)/p.n};});
 state.battles+=jobs.length;
 return pop.map(a=>{const rs=rows.filter(x=>x.a===a.id);const weight=x=>weighted?(field.weights[x.archetype]??0)/opponents.filter(t=>t.archetype===x.archetype).length:1;const totalWeight=rs.reduce((s,x)=>s+weight(x),0);assert(totalWeight>0);const mean=rs.reduce((s,x)=>s+x.rate*weight(x),0)/totalWeight,worst=Math.min(...rs.map(x=>x.rate));return {id:a.id,mean,worst,score:weighted ? .65*mean+.35*worst : mean,rows:rs};}).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
for(let count=0;count<maxGen&&state.generation<maxGen;count++){
 const g=state.generation;
 const r=rng(hash32('md-evolution|'+campaign+'|'+g)),draw=a=>a[Math.floor(r()*a.length)];
 let pop=g===0?starters.map((t,i)=>({id:'g0-seed-'+i,sets:t.sets})):structuredClone(state.population);
 assert(pop.length>=4&&pop.every(t=>candidateLegal(t.sets)));
 const seen=new Set(pop.map(signature));
 function child(i){
  for(let attempt=0;attempt<500;attempt++){
   const p=draw(pop),q=draw(pop),t={id:'g'+g+'-child-'+i,sets:structuredClone(p.sets),parent:p.id};const slot=Math.floor(r()*6),s=t.sets[slot],roll=r();
   if(roll<.43){t.sets[slot]=structuredClone(draw(pool));t.mutation='inventory substitution';}
   else if(roll<.53){t.sets[slot]=structuredClone(draw(q.sets));t.mutation='crossover';}
   else if(roll<.72){const sp=dex.getSpecies(s.species),opts=sp.learnset.map(m=>dex.getMove(m)).filter(m=>m&&!s.moves.includes(m.name));if(!opts.length)continue;s.moves[Math.floor(r()*4)]=draw(opts).name;t.mutation='move';}
   else if(roll<.82){const options=dex.data.items.filter(i=>i.megaStone&&Object.keys(i.megaStone).includes(s.species)).map(i=>i.name);s.item=draw([...items,...options]);t.mutation='item';}
   else if(roll<.94){const a=draw(Object.keys(s.evs).filter(k=>s.evs[k]>0));const b=draw(Object.keys(s.evs).filter(k=>k!==a&&s.evs[k]<32));if(!a||!b)continue;const delta=Math.min(4,s.evs[a],32-s.evs[b]);s.evs[a]-=delta;s.evs[b]+=delta;t.mutation='stat';}
   else{s.nature=draw(natures);t.mutation='nature';}
   const key=signature(t);if(!seen.has(key)&&candidateLegal(t.sets)){seen.add(key);return t;}
  }throw Error('no unique legal child');
 }
 const children=Array.from({length:12},(_,i)=>child(i));
 const all=[...pop,...children];
 const rank=await evaluate(all,fixed,12,'g'+g+'-training',true);
 const elites=[],counts=new Map();for(const x of rank){const t=all.find(t=>t.id===x.id),key=roster(t);if(counts.has(key))continue;elites.push(t);counts.set(key,(counts.get(key)||0)+1);if(elites.length===8)break;}assert(elites.length>=4,'diversity floor');
 save(out+'/generation-'+(g+1)+'.json',{population:all,rank,eliteIds:elites.map(t=>t.id),scope:'sampled move use is team-level, not causal attribution; brought rates include selection-policy bias'});
 state.history.push({generation:g+1,training:rank,selected:elites.map(t=>t.id)});
 state.population=elites;state.generation=g+1;
 console.log(JSON.stringify({generation:state.generation,battles:state.battles,leader:rank[0].id,trainingScore:rank[0].mean,worst:rank[0].worst,fitness:rank[0].score,distinctRosters:counts.size}));
 // Persist only at workflow success; holdout never influences selection or the next population.
 save(cp,state);
 if(state.generation===maxGen){
  const finalists=elites.slice(0,4);
  const winner=finalists[0];
  save(out+'/frozen-shortlist.json',{finalists,status:'provisional'});
  const test=await evaluate(finalists,hold,60,'final-holdout',false);
  const regression=await evaluate(finalists,priorField.holdout,24,'historical-holdout-regression',false);
  execFileSync('python',['../research/shared/coverage_audit.py','--dex','../data/md/dex.json',
   '--teams',out+'/frozen-shortlist.json','--field',out+'/field.json','--output',out+'/defense.json'],{stdio:'inherit'});
  for(const team of finalists)fs.writeFileSync(out+'/'+team.id+'.txt',exportTeam(team.sets));
  save(out+'/evolution-final.json',{scope:'Synthetic comparisons only; PokéSynergy and current M-D whole-roster checks are pending',finalists,winner,test,regression,ladderStatus:'provisional',generation:state.generation,battles:state.battles});
  fs.writeFileSync(out+'/evolution-final.txt',exportTeam(winner.sets));
 }
}
save(cp,state);save(out+'/evolution-progress.json',state);
fs.writeFileSync(out+'/evolution-current.txt',exportTeam(state.population[0].sets));
console.log(JSON.stringify({campaign,generation:state.generation,battles:state.battles,complete:state.generation===maxGen}));
