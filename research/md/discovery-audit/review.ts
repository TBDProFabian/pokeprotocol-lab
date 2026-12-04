// Post-campaign self-audit: do not modify the original campaign or include directed teams.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {validateTeam,exportTeam} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/discovery-audit',input='../audit-input',r=rng(hash32('md-audit-v1'));
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const save=(n,x)=>fs.writeFileSync(out+'/'+n+'.json',JSON.stringify(x,null,2)+'\n');
fs.mkdirSync(out,{recursive:true});
const cert=read('../reports/md/migration-certification.json'), prior=read(input+'/reports/md/migration-certification.json');
const state=read(input+'/.md-evolution/checkpoint.json'), result=read(input+'/reports/md/evolution-final.json');
assert(cert.passed&&prior.passed&&cert.fingerprint===prior.fingerprint&&state.fingerprint===prior.fingerprint&&cert.format===FORMAT_ID);
assert.equal(state.generation,12);assert.equal(state.battles,result.battles);
const screen=read(input+'/reports/md/discovery-screen.json'), inventory=read(input+'/reports/md/discovery-inventory.json');
assert.equal(screen.rankings.length,408);assert(!screen.invalid&&!screen.turncaps&&!inventory.missing.length);
const dex=loadDex(),sd=PS.Dex.forFormat(FORMAT_ID);
const species=s=>sd.species.get(s.species).baseSpecies;
const roster=t=>t.sets.map(species).sort().join('/');
const moves=s=>s.moves.map(m=>sd.moves.get(m));
const isChoice=s=>['choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id);
function flags(s){
 const ms=moves(s),item=sd.items.get(s.item).id,attacks=ms.filter(m=>m.category!=='Status'),f=[];
 if(item==='choicespecs'&&attacks.length&&attacks.every(m=>m.category==='Physical'))f.push('choice-specs-no-special-attacks');
 if(item==='choiceband'&&attacks.length&&attacks.every(m=>m.category==='Special'))f.push('choice-band-no-physical-attacks');
 // Last Resort requires all other moves to have been used during the current stay; Choice lock blocks normal sequencing.
 if(isChoice(s)&&ms.some(m=>m.id==='lastresort')&&!ms.some(m=>m.id==='trick'||m.id==='switcheroo'))f.push('choice-last-resort-conflict');
 if(item==='assaultvest'&&ms.some(m=>m.category==='Status'))f.push('assault-vest-status-conflict');
 if(ms.some(m=>m.id==='focuspunch')&&s.evs.spa>=24&&s.evs.atk<=4)f.push('focus-punch-special-spread-review');
 return f;
}
const mechanical=f=>f!=='focus-punch-special-spread-review';
const priority=screen.rankings.filter(x=>x.score>0).map(x=>x.id),probation=screen.rankings.filter(x=>x.score===0).map(x=>x.id);
const routeOf=s=>inventory.sets.find(x=>x.set.species===s.species&&x.set.item===s.item&&x.set.ability===s.ability)?.id;
const rosterCounts=Object.fromEntries([...new Set(state.population.map(roster))].map(k=>[k,state.population.filter(t=>roster(t)===k).length]));
const flagged=state.population.flatMap(t=>t.sets.map(s=>({team:t.id,species:s.species,item:s.item,moves:s.moves,flags:flags(s)})).filter(x=>x.flags.length));
const policy={scope:'campaign 02 experimental search-pool triage; not legality bans or individual species strength',sourceRun:47305271312,generations:state.generation,priority,probation,probationExplorationFraction:.15,mechanicalRules:['choice-specs-no-special-attacks','choice-band-no-physical-attacks','choice-last-resort-conflict','assault-vest-status-conflict'],reviewRules:['focus-punch-special-spread-review'],maxSameRosterInElite:2,fitness:'0.65 equal-opponent mean + 0.35 worst opponent rate',caveat:'Original screen tested one random roster per route; zero is not proof of dead species. Keep reserve exploration and recheck before lasting demotion.'};
save('next-search-policy',policy);
save('audit',{rosterCounts,flagged,history:state.history.map(g=>({generation:g.generation,leader:g.training[0].id,score:g.training[0].score})),priorityCount:priority.length,probationCount:probation.length,holdout:result.test,limitations:['No per-move execution telemetry was saved in campaign 01','Whole-team scores cannot establish individual causal contributions','Reused holdout now regression, not untouched final validation']});
const all=[],seen=new Set();
const signature=t=>JSON.stringify(t.sets.map(s=>[s.species,s.ability,s.item,s.nature,s.evs,[...s.moves].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
function add(id,sets,meta={}){
 const t={id,sets,...meta},key=signature(t);
 if(seen.has(key)||!validateTeam(sets).ok||new Set(sets.map(species)).size!==6||new Set(sets.filter(s=>s.item).map(s=>s.item)).size!==sets.filter(s=>s.item).length)return false;
 seen.add(key);all.push(t);return true;
}
for(const t of state.population)assert(add(t.id,structuredClone(t.sets),{kind:'historical-elite'}));
const base=result.winner;
const mutate=(id,fn)=>{const sets=structuredClone(base.sets);fn(sets);assert(add(id,sets,{kind:'controlled-repair',parent:base.id}),id+' invalid');};
mutate('repair-leafeon-item',s=>{s[4].item='Choice Band';});
mutate('repair-leafeon-last-resort',s=>{s[4].moves[0]='Knock Off';});
mutate('repair-leafeon-both',s=>{s[4].item='Choice Band';s[4].moves[0]='Knock Off';});
mutate('repair-zoroark-focus-punch',s=>{s[2].moves[2]='Focus Blast';});
mutate('repair-zoroark-poltergeist',s=>{s[2].moves[1]='Shadow Ball';});
mutate('repair-heatran-self-destruct',s=>{s[0].moves[2]='Earth Power';});
mutate('repair-heatran-overheat',s=>{s[0].moves[1]='Heat Wave';});
mutate('repair-heatran-steel-beam',s=>{s[0].moves[0]='Flash Cannon';});
function coherent(s){
 if(s[4].species==='Leafeon'){s[4].item='Choice Band';s[4].moves[0]='Knock Off';}
 if(s[2].species==='Zoroark-Hisui'){s[2].moves=['Hyper Voice','Shadow Ball','Focus Blast','Psychic'];}
 if(s[0].species==='Heatran')s[0].moves=['Flash Cannon','Heat Wave','Earth Power','Protect'];
}
mutate('repair-all',coherent);
const repaired=all.at(-1);
const pool=inventory.sets.filter(x=>x.set.moves.length===4&&!flags(x.set).some(mechanical));
const pset=new Set(priority),qset=new Set(probation);
const p=pool.filter(x=>pset.has(x.id)),q=pool.filter(x=>qset.has(x.id));
function draw(a){return a[Math.floor(r()*a.length)];}
let routeTrials={priority:0,probation:0};
// Controlled partner swaps around the repaired baseline; 18 priority, 4 reserve tests.
for(let i=0;i<22;i++){
 const isReserve=i>=18,source=isReserve?q:p;
 const slot=i%6;
 let accepted=false;
 for(let attempt=0;attempt<300&&!accepted;attempt++){
  const x=draw(source),sets=structuredClone(repaired.sets);
  if(species(x.set)===species(sets[slot]))continue;
  sets[slot]=structuredClone(x.set);
  accepted=add('swap-'+i,sets,{kind:'controlled-partner-swap',parent:repaired.id,slot,removed:repaired.sets[slot].species,route:x.id,pool:isReserve?'probation':'priority'});
 }
 assert(accepted,'unable to generate legal swap');
 routeTrials[isReserve?'probation':'priority']++;
}
save('candidates',all);
const field=read('../data/md/synthetic-seeds.json').teams;
const jobs=[],pairs=[];
for(const a of all)for(const b of field){const start=jobs.length;for(let i=0;i<24;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'md-audit-v1|'+b.id+'|'+Math.floor(i/2)});}pairs.push({a:a.id,b:b.id,start,n:24});}
const results=await runBattles(jobs,{workers:2,onProgress:(done,total)=>{if(done===total||done%512===0)console.log('audit',done,total);}});
assert(results.length===jobs.length&&results.every(Boolean));
const rows=pairs.map(p=>{let w=0,l=0,t=0,invalid=0,caps=0;const brought=Array(6).fill(0);
 for(let i=0;i<p.n;i++){const x=results[p.start+i],side=i%2?'p2':'p1';if(x.winner===side)w++;else if(x.winner)l++;else t++;invalid+=x.p1.stats.invalid+x.p2.stats.invalid;caps+=Number(x.endedBy==='turncap');for(const slot of x[side].brought)brought[slot]++;}
 return {...p,w,l,t,invalid,caps,brought,rate:(w+.5*t)/p.n};});
save('rows',rows);
assert(rows.every(x=>!x.invalid&&!x.caps),'invalid or capped battles; no shortlist promotion');
const ranked=all.map(t=>{const rs=rows.filter(x=>x.a===t.id),mean=rs.reduce((s,x)=>s+x.rate,0)/rs.length,worst=Math.min(...rs.map(x=>x.rate));return {id:t.id,mean,worst,fitness:.65*mean+.35*worst,flags:t.sets.flatMap(s=>flags(s).filter(mechanical)),rows:rs};}).sort((a,b)=>b.fitness-a.fitness||b.mean-a.mean);
const eligible=ranked.filter(x=>!x.flags.length),shortlist=[],counts=new Map();
for(const x of eligible){const t=all.find(t=>t.id===x.id),key=roster(t);if((counts.get(key)||0)>=2)continue;shortlist.push(t);counts.set(key,(counts.get(key)||0)+1);if(shortlist.length===8)break;}
assert(shortlist.length>=4,'insufficient diverse candidates');
save('shortlist',{policy,routeTrials,battles:jobs.length,ranked,shortlist,scope:'regression-screened candidate pool for campaign 02; not untouched competitive validation'});
console.log(JSON.stringify({battles:jobs.length,priority:priority.length,probation:probation.length,rosterCounts,routeTrials,shortlist:shortlist.map(t=>({id:t.id,roster:t.sets.map(s=>s.species)})),ranked:ranked.map(x=>({id:x.id,mean:x.mean,worst:x.worst,fitness:x.fitness,flags:x.flags}))}));
