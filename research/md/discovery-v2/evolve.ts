// Discovery campaign 02. Audited starters, guarded mutations, usage telemetry and distinct final field.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {validateTeam,exportTeam} from '../src/engine/sets.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {runBattles} from '../src/engine/runner.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
const out='../reports/discovery-v2', cp=out+'/checkpoint.json';
fs.mkdirSync(out,{recursive:true});
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const cert=read('../reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
const inv=read('../audit-input/reports/md/discovery-inventory.json'), screen=read('../audit-input/reports/md/discovery-screen.json');
const audit=read('../shortlist-input/reports/discovery-audit/shortlist.json');
const old=read('../audit-input/reports/md/migration-certification.json'), audited=read('../shortlist-input/reports/md/migration-certification.json');
assert(old.passed&&audited.passed&&old.fingerprint===cert.fingerprint&&audited.fingerprint===cert.fingerprint);
assert(audit.policy.sourceRun===47305271312&&audit.shortlist.length===8);
assert(!inv.missing.length&&!screen.invalid&&!screen.turncaps);
const field=read('../data/md/synthetic-seeds.json'), fixed=field.teams;
const dex=loadDex(), sd=PS.Dex.forFormat(FORMAT_ID);
const reserveIds=new Set(audit.policy.probation);
const pool=inv.sets.filter(x=>!reserveIds.has(x.id)).map(x=>x.set), reserve=inv.sets.filter(x=>reserveIds.has(x.id)).map(x=>x.set);
assert(pool.length&&reserve.length);
const roster=t=>t.sets.map(s=>sd.species.get(s.species).baseSpecies).sort().join('/');
function coherent(s){const item=sd.items.get(s.item).id, ms=s.moves.map(m=>sd.moves.get(m)), attacks=ms.filter(m=>m.category!=='Status');return !(item==='choicespecs'&&attacks.length&&attacks.every(m=>m.category==='Physical'))&&!(item==='choiceband'&&attacks.length&&attacks.every(m=>m.category==='Special'))&&!(['choiceband','choicespecs','choicescarf'].includes(item)&&ms.some(m=>m.id==='lastresort')&&!ms.some(m=>['trick','switcheroo'].includes(m.id)));}
const signature=t=>JSON.stringify(t.sets.map(s=>[s.species,s.item,s.ability,s.nature,s.evs,[...s.moves].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const mega=s=>!!sd.items.get(s.item).megaStone;
const legal=sets=>sets.length===6&&new Set(sets.map(s=>sd.species.get(s.species).baseSpecies)).size===6&&new Set(sets.filter(s=>s.item).map(s=>s.item)).size===sets.filter(s=>s.item).length&&sets.every(s=>s.moves.length===4&&new Set(s.moves).size===4&&Object.values(s.evs).reduce((a,b)=>a+b,0)===66&&Object.values(s.evs).every(v=>v>=0&&v<=32)&&(!['assaultvest','choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id)||s.moves.every(m=>sd.moves.get(m).category!=='Status')))&&sets.every(coherent)&&validateTeam(sets).ok;
const campaign='v2';
let state=fs.existsSync(cp)?read(cp):{campaign,fingerprint:cert.fingerprint,generation:0,battles:0,population:[],history:[]};
assert(state.campaign===campaign&&state.fingerprint===cert.fingerprint,'checkpoint input mismatch; reset deliberately');
assert(Number.isInteger(state.generation)&&state.generation>=0&&state.generation<=12);
const save=(p,v)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p+'.tmp',JSON.stringify(v,null,2)+'\n');fs.renameSync(p+'.tmp',p);};
const starters=audit.shortlist.filter(t=>legal(t.sets));
assert(starters.length>=4);
const maxGen=12;
// Create a fixed, unseen set of synthetic composition variants before selection. No candidate data used.
const hr=rng(hash32('md-discovery-v2-unseen-field')), hold=[], known=new Set(fixed.map(signature));
for(let i=0;i<5;i++){let accepted=false;for(let k=0;k<500&&!accepted;k++){const a=fixed[i%fixed.length],b=fixed[Math.floor(hr()*fixed.length)];const t={id:'v2-unseen-'+i,archetype:a.archetype,sets:structuredClone(a.sets)};const slot=Math.floor(hr()*6);t.sets[slot]=structuredClone(b.sets[Math.floor(hr()*6)]);const sig=signature(t);if(known.has(sig)||!legal(t.sets))continue;known.add(sig);hold.push(t);accepted=true;}assert(accepted,'could not generate unseen composition');}
save(out+'/field.json',{training:fixed,holdout:hold,scope:'previous synthetic fields used for training; novel synthetic recombinations held out'});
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
 return pop.map(a=>{const rs=rows.filter(x=>x.a===a.id);const weight=x=>weighted?field.weights[x.archetype]:1;const mean=rs.reduce((s,x)=>s+x.rate,0)/rs.length,worst=Math.min(...rs.map(x=>x.rate));return {id:a.id,mean,worst,score:weighted ? .65*mean+.35*worst : mean,rows:rs};}).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
for(let count=0;count<12&&state.generation<maxGen;count++){
 const g=state.generation;
 const r=rng(hash32('md-evolution|'+campaign+'|'+g)),draw=a=>a[Math.floor(r()*a.length)];
 let pop=g===0?starters.map((t,i)=>({id:'g0-seed-'+i,sets:t.sets})):structuredClone(state.population);
 assert(pop.length>=4&&pop.every(t=>legal(t.sets)));
 const seen=new Set(pop.map(signature));
 function child(i){
  for(let attempt=0;attempt<500;attempt++){
   const p=draw(pop),q=draw(pop),t={id:'g'+g+'-child-'+i,sets:structuredClone(p.sets),parent:p.id};const slot=Math.floor(r()*6),s=t.sets[slot],roll=r();
   if(roll<.43){const useReserve=r()<.15;t.sets[slot]=structuredClone(draw(useReserve?reserve:pool));t.mutation=useReserve?'reserve substitution':'priority substitution';}
   else if(roll<.53){t.sets[slot]=structuredClone(draw(q.sets));t.mutation='crossover';}
   else if(roll<.72){const sp=dex.getSpecies(s.species),opts=sp.learnset.map(m=>dex.getMove(m)).filter(m=>m&&!s.moves.includes(m.name));if(!opts.length)continue;s.moves[Math.floor(r()*4)]=draw(opts).name;t.mutation='move';}
   else if(roll<.82){if(mega(s))continue;s.item=draw(items);t.mutation='item';}
   else if(roll<.94){const a=draw(Object.keys(s.evs).filter(k=>s.evs[k]>0));const b=draw(Object.keys(s.evs).filter(k=>k!==a&&s.evs[k]<32));if(!a||!b)continue;const delta=Math.min(4,s.evs[a],32-s.evs[b]);s.evs[a]-=delta;s.evs[b]+=delta;t.mutation='stat';}
   else{s.nature=draw(natures);t.mutation='nature';}
   const key=signature(t);if(!seen.has(key)&&legal(t.sets)){seen.add(key);return t;}
  }throw Error('no unique legal child');
 }
 const children=Array.from({length:12},(_,i)=>child(i));
 const all=[...pop,...children];
 const rank=await evaluate(all,fixed,12,'g'+g+'-training',true);
 const elites=[],counts=new Map();for(const x of rank){const t=all.find(t=>t.id===x.id),key=roster(t);if((counts.get(key)||0)>=2)continue;elites.push(t);counts.set(key,(counts.get(key)||0)+1);if(elites.length===8)break;}assert(elites.length>=4,'diversity floor');
 save(out+'/generation-'+(g+1)+'.json',{population:all,rank,eliteIds:elites.map(t=>t.id),scope:'sampled move use is team-level, not causal attribution; brought rates include selection-policy bias'});
 state.history.push({generation:g+1,training:rank,selected:elites.map(t=>t.id)});
 state.population=elites;state.generation=g+1;
 console.log(JSON.stringify({generation:state.generation,battles:state.battles,leader:rank[0].id,trainingScore:rank[0].mean,worst:rank[0].worst,fitness:rank[0].score,distinctRosters:counts.size}));
 // Persist only at workflow success; holdout never influences selection or the next population.
 save(cp,state);
 if(state.generation===maxGen){
  const winner=elites[0];const test=await evaluate(elites.slice(0,3),hold,80,'final-holdout',false);
  save(out+'/evolution-final.json',{scope:'synthetic novel compositions, heuristic opponents; holdout not used for parent selection',finalists:elites.slice(0,3),winner,test,generation:state.generation,battles:state.battles});
  fs.writeFileSync(out+'/evolution-final.txt',exportTeam(winner.sets));
 }
}
save(cp,state);save(out+'/evolution-progress.json',state);
fs.writeFileSync(out+'/evolution-current.txt',exportTeam(state.population[0].sets));
console.log(JSON.stringify({campaign,generation:state.generation,battles:state.battles,complete:state.generation===maxGen}));
