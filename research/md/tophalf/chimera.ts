import fs from 'node:fs';
import {runBattles} from '../src/engine/runner.ts';
import {assessSet} from './discovery_usage_gate.ts';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {normalizeSet,validateTeam,exportTeam} from '../src/engine/sets.ts';
const read = path => JSON.parse(fs.readFileSync('../'+path,'utf8'));
const dex = loadDex(), sd = PS.Dex.forFormat(FORMAT_ID);
assert(read('reports/md/migration-certification.json').passed);
const out = '../reports/md-tophalf/';

const entrants = read('reports/md-tophalf/entrants.json');
const discovery = read('discovery/reports/discovery-v3/evolution-final.json').winner.sets;
const usageGate=read('discovery/reports/discovery-usage/usage.json');
assert(usageGate.regulation==='M-D'&&usageGate.threshold===1&&usageGate.comparison==='below');
const stats = ['hp','atk','def','spa','spd','spe'];
const usage = read('spread-source.json');
function spread(p,species){
 const entries = Object.entries(usage[species]?.Spreads ?? {}).sort((a,b)=>Number(b[1])-Number(a[1]));
 for(const [key] of entries){
  const [nature,values] = key.split(':');
  if(nature!==p.nature||!values) continue;
  const points=values.split('/').map(Number);
  if(points.length===6 && points.every(v=>Number.isInteger(v)&&v>=0&&v<=32)&&points.reduce((a,b)=>a+b,0)===66)
   return {evs:Object.fromEntries(stats.map((k,i)=>[k,points[i]])),source:'published same-nature spread, '+process.env.SPREAD_SCOPE};
 }
 // Sheets omit SP. A deterministic estimate is identified separately from measured usage.
 const attacks=p.attacks.map(m=>sd.moves.get(m).category);
 const power=attacks.filter(c=>c==='Physical').length>attacks.filter(c=>c==='Special').length?'atk':'spa';
 const nature=sd.natures.get(p.nature);
 const primary=nature.plus??power;
 const second=primary==='hp'?power:(primary==='spe'?power:'hp');
 const last=stats.find(k=>k!==primary&&k!==second&&k!==nature.minus&&['spe','def','spd'].includes(k));
 return {evs:{[primary]:32,[second]:32,[last]:2},source:'modeled SP, no published matching spread'};
}
const exclusions=[], field=[];
for(const row of entrants){
 const sources=[];
 const sets=row.roster.map(p=>{
  const species=sd.species.get(p.id).name;
  const spec=spread(p,species);
  sources.push(spec.source);
  return normalizeSet({species,level:50,nature:p.nature,item:p.item??'',ability:p.ability,moves:p.attacks,evs:Object.fromEntries(stats.map(k=>[k,spec.evs[k]??0]))});
 });
 const result=validateTeam(sets);
 if(!result.ok){exclusions.push({id:row.id,problems:result.problems});continue;}
 field.push({id:row.id,event:row.event,place:row.place,sets,sources,inferred:row.roster.map(p=>p.inferred||[])});
}
assert(field.length>0 && validateTeam(discovery).ok);
{
 fs.writeFileSync(out+'validated.json',JSON.stringify(field));
 fs.writeFileSync(out+'excluded.json',JSON.stringify(exclusions));
}

const save=(name,value)=>fs.writeFileSync(out+name+'.json',JSON.stringify(value,null,2)+'\n');
const setKey=s=>JSON.stringify([s.species,s.ability,s.item,s.nature,s.evs,[...s.moves].sort()]);
const sig=t=>t.sets.map(setKey).sort().join('|');
const species=s=>sd.species.get(s.species).baseSpecies;
const roster=t=>t.sets.map(species).sort().join('|');
const active=s=>assessSet(s,usageGate,m=>sd.moves.get(m)).status==='active';
function legal(sets){
 return sets.length===6&&new Set(sets.map(species)).size===6&&new Set(sets.filter(s=>s.item).map(s=>s.item)).size===sets.filter(s=>s.item).length&&sets.every(s=>s.moves.length===4&&new Set(s.moves).size===4&&Object.values(s.evs).reduce((a,b)=>a+b,0)===66&&Object.values(s.evs).every(v=>Number.isInteger(v)&&v>=0&&v<=32))&&validateTeam(sets).ok;
}
const clean=field.filter(t=>legal(t.sets));assert(clean.length);
const byEvent=new Map();for(const t of clean){const group=byEvent.get(t.event)||[];group.push(t);byEvent.set(t.event,group);}
const eventIds=[...byEvent.keys()].sort((a,b)=>hash32('chimera-tophalf-split|'+a)-hash32('chimera-tophalf-split|'+b));
const heldEvents=new Set(eventIds.filter((_,i)=>i%5===0));const train=clean.filter(t=>!heldEvents.has(t.event)),hold=clean.filter(t=>heldEvents.has(t.event));assert(train.length&&hold.length);
const donorMap=new Map();const disposition={active:0,low:0,incoherent:0,unmeasured:0};
for(const t of train)for(const [slot,s] of t.sets.entries()){
 const status=assessSet(s,usageGate,m=>sd.moves.get(m)).status;disposition[status]++;
 if(status!=='active')continue;
 const k=setKey(s),d=donorMap.get(k)||{set:s,sources:[]};d.sources.push({event:t.event,entrant:t.id,slot,spread:t.sources[slot],inferred:t.inferred[slot]});donorMap.set(k,d);
}
const donors=[...donorMap.values()];assert(new Set(donors.map(d=>species(d.set))).size>=6,'insufficient tournament-derived measured active species; refresh usage evidence rather than bypass gate');
const r=rng(hash32('chimera-tophalf-v1')),draw=a=>a[Math.floor(r()*a.length)];
// Keep published opponents intact. Quarantine competitive candidate combinations
// that rely on an unverified item/activation assumption. Do not ban the donor species.
const qualityRejects={};
function coherence(sets){
 const problems=[];
 const terrain={
  electricseed:['electricterrain','electricsurge','hadronengine'],
  grassyseed:['grassyterrain','grassysurge'],
  psychicseed:['psychicterrain','psychicsurge'],
  mistyseed:['mistyterrain','mistysurge']
 };
 const key=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const triggers=new Set();
 for(const s of sets){
  triggers.add(key(s.ability));
  for(const m of s.moves)triggers.add(key(m));
  const mega=s.item?dex.megaForStone(s.item,s.species):null;
  if(mega)for(const a of Object.values(mega.abilities))triggers.add(key(a));
 }
 for(const s of sets){
  const item=key(s.item),moves=s.moves.map(key);
  if(['choicescarf','choiceband','choicespecs'].includes(item)&&moves.includes('protect')&&!moves.some(m=>['trick','switcheroo'].includes(m)))
   problems.push('choice-lock Protect without item removal plan');
  if(terrain[item]&&!terrain[item].some(t=>triggers.has(t)))
   problems.push('terrain seed without own setter; opponent-dependent activation requires separate evidence');
 }
 return problems;
}
const seen=new Set(),all=[],control={id:'previous-chimera-control',sets:discovery};
function add(t){
 if(!legal(t.sets)||!t.sets.every(active)||seen.has(sig(t)))return false;const problems=coherence(t.sets);if(problems.length){for(const p of problems)qualityRejects[p]=(qualityRejects[p]||0)+1;return false;}seen.add(sig(t));all.push(t);return true;
}
for(const t of train)add({...t,id:'entrant-'+t.id,origin:'published top-half roster with reported inference'});
for(let i=0;i<36;i++){
 let made=false;for(let tries=0;tries<1000&&!made;tries++){
  const sets=[],provenance=[];for(let j=0;j<6;j++){const d=draw(donors);sets.push(structuredClone(d.set));provenance.push(setKey(d.set));}
  made=add({id:'recombined-'+i,sets,donors:provenance,origin:'measured tournament set recombination'});
 }
 if(!made)break;
}
assert(all.length>=12,'insufficient eligible candidate builds');
save('pool',{events:eventIds,heldEvents:[...heldEvents],published:entrants.length,validated:clean.length,excluded:exclusions,training:train.length,holdout:hold.length,disposition,donors,eligibleCandidateCount:all.length,usageSource:usageGate.speciesSource,scope:'All published legal top-half entrants retained as opponents, exact duplicate set donors collapsed with source records; competitive candidates require existing 1% usage gate. Event holdout is withheld in this campaign but some old top16 entries have been used in historical research.'});
let total=0;
function sampleField(phase,count){
 const rr=rng(hash32('chimera-tophalf-field|'+phase));const arr=[];
 for(const id of eventIds.filter(id=>!heldEvents.has(id))){const group=[...byEvent.get(id)];for(let i=0;i<Math.min(count,group.length);i++){const k=Math.floor(rr()*group.length);arr.push(group.splice(k,1)[0]);}}
 return arr;
}
async function evalTeams(teams,opponents,label,n=2){
 const jobs=[],pairs=[];for(const a of teams)for(const b of opponents){const start=jobs.length;for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'chimera-tophalf|'+label+'|'+b.id+'|'+Math.floor(i/2)});}pairs.push({a:a.id,b:b.id,event:b.event,start,n});}
 const results=await runBattles(jobs,{workers:2,onProgress:(done,count)=>{if(done===count||done%1024===0)console.log(label,done,count);}});
 assert(results.length===jobs.length&&results.every(Boolean));
 const rows=pairs.map(p=>{let wins=0,ties=0;const brought=Array(6).fill(0),leads={};
 for(let i=0;i<n;i++){const k=p.start+i,job=jobs[k],side=i%2?'p2':'p1';let x=results[k];if(x.endedBy==='turncap'){const a=makePlayer(job.p1Player,dex,hash32(job.seed+'|p1'),undefined),b=makePlayer(job.p2Player,dex,hash32(job.seed+'|p2'),undefined);x=playBattle({p1:job.p1,p2:job.p2,players:[a.player,b.player],assume:[a.assume,b.assume],seed:job.seed,maxTurns:180,keepLog:true});}assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid/capped '+job.seed);wins+=Number(x.winner===side);ties+=Number(!x.winner);for(const s of x[side].brought)brought[s]++;const lead=[...x[side].leads].sort().join(',');leads[lead]=(leads[lead]||0)+1;}
 return {...p,wins,ties,rate:(wins+.5*ties)/n,brought,leads};});
 total+=jobs.length;save(label+'-rows',rows);
 return teams.map(t=>{const rs=rows.filter(x=>x.a===t.id),events=new Map();for(const row of rs){const v=events.get(row.event)||[];v.push(row.rate);events.set(row.event,v);}const rates=[...events.values()].map(v=>v.reduce((s,x)=>s+x,0)/v.length),mean=rates.reduce((s,x)=>s+x,0)/rates.length,worst=Math.min(...rates);return{id:t.id,mean,worst,score:.8*mean+.2*worst};}).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
function elite(rank,teams,n){const counts=new Map(),chosen=[];for(const x of rank){const t=teams.find(t=>t.id===x.id),k=roster(t);if((counts.get(k)||0)>=2)continue;counts.set(k,(counts.get(k)||0)+1);chosen.push(t);if(chosen.length===n)break;}return chosen;}
let ranking=await evalTeams(all,sampleField('initial',1),'initial'),pop=elite(ranking,all,12);save('initial',{ranking,population:pop});
for(let g=0;g<4;g++){
 const children=[];for(let i=0;i<18;i++){let accepted=false;for(let j=0;j<500&&!accepted;j++){const p=draw(pop),q=draw(pop),sets=structuredClone(p.sets),slot=Math.floor(r()*6),d=r()<.25?{set:draw(q.sets)}:draw(donors);sets[slot]=structuredClone(d.set);const child={id:'g'+g+'-child-'+i,sets,parent:p.id,changedSlot:slot,donor:setKey(d.set)};if(add(child)){children.push(child);accepted=true;}}}
 const trial=[...pop,...children];ranking=await evalTeams(trial,sampleField('g'+g,2),'g'+g);pop=elite(ranking,trial,12);save('generation-'+g,{ranking,elites:pop,children});console.log(JSON.stringify({generation:g+1,leader:ranking[0].id,total}));
}
const finalCandidates=pop.slice(0,6);assert(finalCandidates.length);
const development=await evalTeams([...finalCandidates,control],train,'full-development');
const selected=finalCandidates.find(t=>t.id===development.find(x=>x.id!==control.id).id);
const final=await evalTeams([selected,control],hold,'event-holdout');
save('summary',{status:'provisional',total,published:entrants.length,validated:clean.length,training:train.length,holdout:hold.length,heldEvents:[...heldEvents],selected,development,final,qualityRejects,limitations:['Reconstructed SP where unavailable; incomplete published rosters excluded.','No independent actual human play. Existing heuristic preview requires separate audit.','PokéSynergy interactive finalist audit pending.','Staged screening, not a full expanded all-pairs league.']});
fs.writeFileSync(out+'selected.txt',exportTeam(selected.sets));console.log(JSON.stringify({total,selected:selected.id,sets:selected.sets,development,final,qualityRejects}));
