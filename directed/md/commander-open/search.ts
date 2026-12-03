// Isolated Commander gauntlet; never writes Discovery state or trains on observed rankings.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {PS} from '../src/engine/vendor.ts';
import {importTeam,exportTeam,validateTeam,normalizeSet} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/commander-open',src='../directed/md/commander';
fs.mkdirSync(out,{recursive:true});
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const save=(n,x)=>fs.writeFileSync(out+'/'+n+'.json',JSON.stringify(x,null,2)+'\n');
const cert=read('../reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
const original=importTeam(fs.readFileSync(src+'/control.txt','utf8'));
assert.equal(original.length,6);assert.equal(original[0].species,'Dondozo');assert.equal(original[1].species,'Tatsugiri');assert.equal(original[1].ability,'Commander');
const sd=PS.Dex.forFormat(FORMAT_ID);
function check(t){
 const v=validateTeam(t.sets);assert(v.ok,t.id+': '+JSON.stringify(v.problems));
 assert.equal(new Set(t.sets.map(s=>sd.species.get(s.species).baseSpecies)).size,6,t.id+' species clause');
 assert.equal(new Set(t.sets.map(s=>s.item).filter(Boolean)).size,t.sets.filter(s=>s.item).length,t.id+' item clause');
 for(const s of t.sets){assert.equal(s.moves.length,4,t.id+' moves');assert.equal(Object.values(s.evs).reduce((a,b)=>a+b,0),66,t.id+' stat points');}
}
function build(species,item,ability,nature,evs,moves){return normalizeSet({species,item,ability,nature,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0,...evs},moves,level:50});}
const heat=build('Heatran','Life Orb','Flash Fire','Modest',{hp:24,spa:32,spe:10},['Heat Wave','Earth Power','Flash Cannon','Protect']);
const raichu=build('Raichu','Focus Sash','Lightning Rod','Timid',{hp:2,spa:32,spe:32},['Fake Out','Thunderbolt','Encore','Protect']);
const fros=build('Froslass','Froslassite','Cursed Body','Timid',{hp:2,spa:32,spe:32},['Blizzard','Shadow Ball','Haze','Protect']);
const ninetales=build('Ninetales-Alola','Light Clay','Snow Warning','Timid',{hp:32,spa:2,spe:32},['Freeze-Dry','Moonblast','Aurora Veil','Protect']);
const floette=build('Floette-Eternal','Floettite','Flower Veil','Modest',{hp:24,spa:32,spe:10},['Light of Ruin','Dazzling Gleam','Energy Ball','Protect']);
const milotic=build('Milotic','Adrenaline Orb','Competitive','Modest',{hp:24,def:20,spa:12,spe:10},['Scald','Ice Beam','Haze','Recover']);
const seeds=read('../data/md/synthetic-seeds.json').teams;
const seed=id=>structuredClone(seeds.find(t=>t.id===id).sets);
function team(id,sets){return {id,sets};}
const training=seeds.filter(t=>!t.holdout).map(t=>team(t.id,t.sets));
const holdout=seeds.filter(t=>t.holdout).map(t=>team(t.id,t.sets));
// Invented matchup compositions informed by observed ranks, not reported actual teams.
const snow=seed('balance');snow[0]=fros;snow[3]=ninetales;
const electric=seed('dragon-artillery');electric[5]={...structuredClone(raichu),item:'Magnet'};
const fairy=seed('fairy');fairy[0]=floette;
const haze=seed('balance');haze[5]=milotic;
training.push(team('snow-freeze-dry-haze',snow),team('dragon-lightning-rod',electric),team('floette-fairy',fairy),team('competitive-haze',haze));

const dex=loadDex();
const inventory=read('../reports/md/discovery-inventory.json');
assert(!inventory.missing.length);
const r=rng(hash32('cactus-open-v2'));
const draw=a=>a[Math.floor(r()*a.length)];
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const species=s=>sd.species.get(s.species).baseSpecies;
const core=s=>['Dondozo','Tatsugiri'].includes(species(s));
const sig=t=>JSON.stringify(t.sets.map(s=>[s.species,s.ability,s.item,s.nature,s.evs,[...s.moves].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const restricted=s=>['assaultvest','choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id);
function legal(sets){
 if(sets.length!==6||species(sets[0])!=='Dondozo'||species(sets[1])!=='Tatsugiri')return false;
 if(new Set(sets.map(species)).size!==6||new Set(sets.filter(s=>s.item).map(s=>s.item)).size!==sets.filter(s=>s.item).length)return false;
 if(sets.some(s=>s.moves.length!==4||new Set(s.moves).size!==4||Object.values(s.evs).reduce((a,b)=>a+b,0)!==66||Object.values(s.evs).some(v=>v<0||v>32)||restricted(s)&&s.moves.some(m=>sd.moves.get(m).category==='Status')))return false;
 return validateTeam(sets).ok;
}
const full=inventory.sets.filter(x=>x.set.moves.length===4&&Object.values(x.set.evs).reduce((a,b)=>a+b,0)===66&&(!restricted(x.set)||x.set.moves.every(m=>sd.moves.get(m).category!=='Status')));
const partners=full.filter(x=>!core(x.set));
const groups=new Map();for(const x of partners){if(!groups.has(x.id))groups.set(x.id,[]);groups.get(x.id).push(x.set);}
const allItems=dex.data.items.filter(i=>!i.megaStone).map(i=>i.name);
const natures=['Adamant','Modest','Jolly','Timid','Bold','Calm','Impish','Careful','Brave','Quiet','Relaxed','Sassy'];
const pairs=[];
for(const d of ['Unaware','Oblivious','Water Veil'])for(const form of ['Tatsugiri','Tatsugiri-Droopy','Tatsugiri-Stretchy'])for(const ability of ['Commander','Storm Drain'])for(const stone of [true,false]){
 const sets=structuredClone(original.slice(0,2));sets[0].ability=d;sets[1].species=form;sets[1].ability=ability;sets[1].item=stone?'Tatsugirinite':'Focus Sash';pairs.push({id:[d,form,ability,stone?'stone':'ordinary'].join('|'),sets});
}
assert.equal(pairs.length,36);
const seen=new Set(),candidates=[];
function add(id,sets,meta={}){
 const t={id,sets,...meta};const key=sig(t);
 if(!legal(sets)||seen.has(key))return false;
 seen.add(key);candidates.push(t);return true;
}
function assemble(pair,anchor){
 for(let attempt=0;attempt<120;attempt++){
  const sets=structuredClone(pair.sets);const ids=new Set(sets.map(species)),items=new Set(sets.map(s=>s.item).filter(Boolean));
  const insert=s=>{if(ids.has(species(s))||s.item&&items.has(s.item))return false;sets.push(structuredClone(s));ids.add(species(s));if(s.item)items.add(s.item);return true;};
  if(anchor&&!insert(anchor))continue;
  for(const g of shuffle([...groups.values()])){if(sets.length===6)break;for(const s of shuffle(g))if(insert(s))break;}
  if(legal(sets))return sets;
 }
 return null;
}
assert(add('cactus-v1-control',structuredClone(original)));
const heatControl=structuredClone(original);heatControl[5]=heat;assert(add('gauntlet-01-heatran',heatControl));
const pairCoverage=[];
for(let i=0;i<pairs.length;i++){
 const p=pairs[i];const fixed=structuredClone([...p.sets,...original.slice(2)]);
 const a=add('core-'+i+'-control-context',fixed,{pair:p.id});
 const duplicate=legal(fixed)&&seen.has(sig({sets:fixed}));
 let b=false;for(let j=0;j<20&&!b;j++){const t=assemble(p,null);if(t)b=add('core-'+i+'-fresh-context',t,{pair:p.id});}
 assert((a||duplicate)&&b,'core pair not covered: '+p.id);pairCoverage.push({id:p.id,controlContext:a||duplicate,freshContext:b});
}
const routeCoverage=[];let count=0;
for(const [id,g] of groups){
 let ok=false;
 for(let attempt=0;attempt<60&&!ok;attempt++){const p=pairs[(count+attempt)%pairs.length];const t=assemble(p,draw(g));if(t)ok=add('partner-'+count,t,{anchor:id,pair:p.id});}
 assert(ok,'partner route missing '+id);routeCoverage.push(id);count++;
}
save('inventory',{scope:'all legal core ability/form/Mega combinations plus one sampled context per eligible partner route; not exhaustive builds',pairCoverage,routeCoverage,allInventoryRoutes:inventory.coverage.length,candidateCount:candidates.length});
for(const t of [...training,...holdout])check(t);
const observed=read('../observations/md/2026-12-03-champions-usage-top20.json');
const fieldSpecies=new Set([...training,...holdout].flatMap(t=>t.sets.map(species)));
const coverage=observed.ranks.map(x=>({...x,covered:fieldSpecies.has(x.species)}));
save('field',{training,regressionBenchmark:holdout,coverage,scope:'equal-weight synthetic compositions; no inferred usage percentages'});
save('screen-candidates',candidates);
let total=0;
async function assess(candidates,opponents,n,phase){
 const jobs=[],pairs=[];
 for(const a of candidates)for(const b of opponents){
  const start=jobs.length;
  for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'cactus-open-v2|'+phase+'|'+b.id+'|'+Math.floor(i/2)});}
  pairs.push({a:a.id,b:b.id,start,n});
 }
 const results=await runBattles(jobs,{workers:2,onProgress:(done,count)=>{if(done===count||done%256===0)console.log(phase,done,count);}});
 assert.equal(results.length,jobs.length);assert(results.every(Boolean));
 const rows=pairs.map(p=>{
  let wins=0,losses=0,ties=0,invalid=0,caps=0,coreBrought=0,mega=0;const brought=Array(6).fill(0),leads=Array(6).fill(0);
  for(let i=0;i<p.n;i++){const x=results[p.start+i],side=i%2?'p2':'p1',s=x[side];if(x.winner===side)wins++;else if(x.winner)losses++;else ties++;invalid+=x.p1.stats.invalid+x.p2.stats.invalid;caps+=Number(x.endedBy==='turncap');if(s.brought.includes(0)&&s.brought.includes(1))coreBrought++;if(s.stats.megaTurn!==null)mega++;for(const k of s.brought)brought[k]++;for(const k of s.leads)leads[k]++;}
  return {...p,wins,losses,ties,invalid,caps,coreBrought,mega,brought,leads,rate:(wins+.5*ties)/p.n};
 });
 total+=jobs.length;save(phase+'-rows',rows);
 assert(rows.every(x=>x.invalid===0&&x.caps===0),'invalid choices or turn caps; no promotion');
 return candidates.map(a=>{const rs=rows.filter(x=>x.a===a.id);return {id:a.id,score:rs.reduce((s,x)=>s+x.rate,0)/rs.length,worst:Math.min(...rs.map(x=>x.rate)),rows:rs};}).sort((a,b)=>b.score-a.score||b.worst-a.worst||a.id.localeCompare(b.id));
}

const screen=await assess(candidates,training,2,'screen');
save('screen-ranking',screen);
let pop=screen.slice(0,18).map(x=>candidates.find(t=>t.id===x.id));
const control=candidates[0],previous=candidates[1];
if(!pop.some(t=>t.id===control.id))pop.push(control);
if(!pop.some(t=>t.id===previous.id))pop.push(previous);
function child(parent,other,id){
 for(let a=0;a<500;a++){
  const t={id,sets:structuredClone(parent.sets),parent:parent.id};const slot=Math.floor(r()*6),s=t.sets[slot],roll=r();
  if(roll<.22){
   const source=slot<2?full.filter(x=>species(x.set)===species(s)):partners;
   t.sets[slot]=structuredClone(draw(source).set);t.mutation='legal set substitution';
  }else if(roll<.38){
   t.sets[slot]=structuredClone(slot<2?other.sets[slot]:draw(other.sets.slice(2)));t.mutation='crossover';
  }else if(roll<.55){
   const opts=dex.getSpecies(s.species).learnset.map(m=>dex.getMove(m)).filter(m=>m&&!s.moves.includes(m.name));if(!opts.length)continue;
   s.moves[Math.floor(r()*4)]=draw(opts).name;t.mutation='move';
  }else if(roll<.68){
   const stones=dex.data.items.filter(i=>i.megaStone&&Object.keys(i.megaStone).some(k=>k===s.species)).map(i=>i.name);
   s.item=draw([...allItems,...stones]);t.mutation='item or mega';
  }else if(roll<.80){
   s.ability=draw(Object.values(dex.getSpecies(s.species).abilities));t.mutation='ability';
  }else if(roll<.92){
   const from=draw(Object.keys(s.evs).filter(k=>s.evs[k]>0)),to=draw(Object.keys(s.evs).filter(k=>k!==from&&s.evs[k]<32));if(!from||!to)continue;const n=Math.min(4,s.evs[from],32-s.evs[to]);s.evs[from]-=n;s.evs[to]+=n;t.mutation='stats';
  }else{s.nature=draw(natures);t.mutation='nature';}
  const k=sig(t);if(legal(t.sets)&&!seen.has(k)){seen.add(k);return t;}
 }
 throw Error('unable to generate legal child '+id);
}
for(let g=0;g<4;g++){
 const trial=[...pop,...Array.from({length:16},(_,i)=>child(draw(pop),draw(pop),'g'+g+'-child-'+i))];
 const rank=await assess(trial,training,12,'generation-'+g);
 pop=rank.slice(0,10).map(x=>trial.find(t=>t.id===x.id));
 save('generation-'+g,{rank,elites:pop});
 console.log(JSON.stringify({generation:g+1,leader:rank[0].id,score:rank[0].score,total}));
}
const finalists=[...pop];for(const t of [control,previous])if(!finalists.some(x=>x.id===t.id))finalists.push(t);
const promotion=await assess(finalists,training,40,'promotion');save('promotion',promotion);
const winner=finalists.find(t=>t.id===promotion[0].id);
const comparison=[winner,...[control,previous].filter(t=>t.id!==winner.id)];
const regression=await assess(comparison,holdout,100,'regression-holdout');
const report={scope:'synthetic, heuristic, repeated holdout archetypes with new seeds; not real ladder win rate',format:FORMAT_ID,pins:PINS,total,coverage,pairCoverage,routeCoverage,selected:winner,training:promotion,regression,limitations:['The only fixed species are Dondozo and Tatsugiri; ability, form, Mega, moves, partner roster, item and spread may vary.','All core combinations and sampled partner routes screened, not exhaustive set combinations.','Prior holdout archetypes already used in Gauntlet 01; this is a regression benchmark, not novel external validation.','Ordinal ranks are not usage weights.']};
save('summary',report);fs.writeFileSync(out+'/selected.txt',exportTeam(winner.sets));
console.log(JSON.stringify({total,selected:winner.id,sets:winner.sets,training:promotion.map(x=>({id:x.id,score:x.score,worst:x.worst})),regression:regression.map(x=>({id:x.id,score:x.score,worst:x.worst})),pairs:pairCoverage.length,routes:routeCoverage.length}));
