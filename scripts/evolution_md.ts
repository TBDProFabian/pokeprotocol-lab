// Resumable Discovery evolution. All training is synthetic; holdouts never select parents.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {validateTeam,exportTeam} from '../src/engine/sets.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/md', cp='../.md-evolution/checkpoint.json';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const cert=read(out+'/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
const inv=read(out+'/discovery-inventory.json'), screen=read(out+'/discovery-screen.json');
const candidates=read(out+'/discovery-candidate-teams.json').candidates;
assert(!inv.missing.length&&!screen.invalid&&!screen.turncaps);
const field=read('../data/md/synthetic-seeds.json'), fixed=field.teams.filter(t=>!t.holdout), hold=field.teams.filter(t=>t.holdout);
const dex=loadDex(), sd=PS.Dex.forFormat(FORMAT_ID);
const pool=inv.sets.map(x=>x.set);
const signature=t=>JSON.stringify(t.sets.map(s=>[s.species,s.item,s.ability,s.nature,s.evs,[...s.moves].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const mega=s=>!!sd.items.get(s.item).megaStone;
const legal=sets=>sets.length===6&&new Set(sets.map(s=>sd.species.get(s.species).baseSpecies)).size===6&&new Set(sets.filter(s=>s.item).map(s=>s.item)).size===sets.filter(s=>s.item).length&&sets.every(s=>s.moves.length===4&&new Set(s.moves).size===4&&Object.values(s.evs).reduce((a,b)=>a+b,0)===66&&Object.values(s.evs).every(v=>v>=0&&v<=32)&&(!['assaultvest','choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id)||s.moves.every(m=>sd.moves.get(m).category!=='Status')))&&validateTeam(sets).ok;
const campaign=process.env.MD_CAMPAIGN||'v1';
let state=fs.existsSync(cp)?read(cp):{campaign,fingerprint:cert.fingerprint,generation:0,battles:0,population:[],history:[]};
assert(state.campaign===campaign&&state.fingerprint===cert.fingerprint,'checkpoint input mismatch; reset deliberately');
assert(Number.isInteger(state.generation)&&state.generation>=0&&state.generation<=12);
const save=(p,v)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p+'.tmp',JSON.stringify(v,null,2)+'\n');fs.renameSync(p+'.tmp',p);};
const starters=screen.rankings.slice(0,16).map(x=>candidates.find(t=>t.id===x.id)).filter(t=>t&&legal(t.sets));
assert(starters.length>=4);
const maxGen=12;
const items=dex.data.items.filter(i=>!i.megaStone).map(i=>i.name);
const natures=['Adamant','Modest','Jolly','Timid','Bold','Calm','Impish','Careful','Brave','Quiet','Relaxed','Sassy'];
async function evaluate(pop, opponents, n, phase, weighted){
 const jobs=[],pairs=[];
 for(const a of pop)for(const b of opponents){
  const start=jobs.length;
  for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'md-evolution|'+campaign+'|'+phase+'|'+b.id+'|'+Math.floor(i/2)});}
  pairs.push({a:a.id,b:b.id,archetype:b.archetype,start,n});
 }
 const results=await runBattles(jobs,{workers:2});
 assert.equal(results.length,jobs.length);assert(results.every(Boolean));
 const rows=pairs.map(p=>{let w=0,l=0,t=0;for(let i=0;i<p.n;i++){const x=results[p.start+i];assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid battle; no checkpoint advancement');if(x.winner===(i%2?'p2':'p1'))w++;else if(x.winner)l++;else t++;}return {...p,w,l,t,rate:(w+.5*t)/p.n};});
 state.battles+=jobs.length;
 return pop.map(a=>{const rs=rows.filter(x=>x.a===a.id);const weight=x=>weighted?field.weights[x.archetype]:1;return {id:a.id,score:rs.reduce((s,x)=>s+weight(x)*x.rate,0)/rs.reduce((s,x)=>s+weight(x),0),rows:rs};}).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
for(let count=0;count<2&&state.generation<maxGen;count++){
 const g=state.generation;
 const r=rng(hash32('md-evolution|'+campaign+'|'+g)),draw=a=>a[Math.floor(r()*a.length)];
 let pop=g===0?starters.map((t,i)=>({id:'g0-seed-'+i,sets:t.sets})):structuredClone(state.population);
 assert(pop.length>=4&&pop.every(t=>legal(t.sets)));
 const seen=new Set(pop.map(signature));
 function child(i){
  for(let attempt=0;attempt<500;attempt++){
   const p=draw(pop),q=draw(pop),t={id:'g'+g+'-child-'+i,sets:structuredClone(p.sets),parent:p.id};const slot=Math.floor(r()*6),s=t.sets[slot],roll=r();
   if(roll<.30){t.sets[slot]=structuredClone(draw(pool));t.mutation='full-roster substitution';}
   else if(roll<.45){t.sets[slot]=structuredClone(draw(q.sets));t.mutation='crossover';}
   else if(roll<.65){const sp=dex.getSpecies(s.species),opts=sp.learnset.map(m=>dex.getMove(m)).filter(m=>m&&!s.moves.includes(m.name));if(!opts.length)continue;s.moves[Math.floor(r()*4)]=draw(opts).name;t.mutation='move';}
   else if(roll<.77){if(mega(s))continue;s.item=draw(items);t.mutation='item';}
   else if(roll<.89){const a=draw(Object.keys(s.evs).filter(k=>s.evs[k]>0));const b=draw(Object.keys(s.evs).filter(k=>k!==a&&s.evs[k]<32));if(!a||!b)continue;const delta=Math.min(4,s.evs[a],32-s.evs[b]);s.evs[a]-=delta;s.evs[b]+=delta;t.mutation='stat';}
   else{s.nature=draw(natures);t.mutation='nature';}
   const key=signature(t);if(!seen.has(key)&&legal(t.sets)){seen.add(key);return t;}
  }throw Error('no unique legal child');
 }
 const children=Array.from({length:12},(_,i)=>child(i));
 const all=[...pop,...children];
 const rank=await evaluate(all,fixed,12,'g'+g+'-training',true);
 const elites=rank.slice(0,8).map(x=>all.find(t=>t.id===x.id));
 state.history.push({generation:g+1,training:rank,selected:elites.map(t=>t.id)});
 state.population=elites;state.generation=g+1;
 console.log(JSON.stringify({generation:state.generation,battles:state.battles,leader:rank[0].id,trainingScore:rank[0].score}));
 // Persist only at workflow success; holdout never influences selection or the next population.
 if(state.generation===maxGen){
  const winner=elites[0];const test=await evaluate([winner],hold,80,'final-holdout',false);
  save(out+'/evolution-final.json',{scope:'synthetic only, heuristic opponents',winner,test,generation:state.generation,battles:state.battles});
  fs.writeFileSync(out+'/evolution-final.txt',exportTeam(winner.sets));
 }
}
save(cp,state);save(out+'/evolution-progress.json',state);
fs.writeFileSync(out+'/evolution-current.txt',exportTeam(state.population[0].sets));
console.log(JSON.stringify({campaign,generation:state.generation,battles:state.battles,complete:state.generation===maxGen}));
