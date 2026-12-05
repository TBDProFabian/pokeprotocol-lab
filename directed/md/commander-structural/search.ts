// Isolated Commander gauntlet; never writes Discovery state or trains on observed rankings.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {importTeam,exportTeam,validateTeam,normalizeSet} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/commander-structural',src='../directed/md/commander';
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

const control=team('cactus-v1-control',structuredClone(original));
const heatControl=structuredClone(original);heatControl[5]=structuredClone(heat);
const previous=team('gauntlet-01-heatran',heatControl);
const whi=build('Whimsicott','Focus Sash','Prankster','Timid',{hp:32,spa:2,spe:32},['Tailwind','Moonblast','Taunt','Encore']);
const whiHerb={...structuredClone(whi),item:'Mental Herb'};
const megaHeat=build('Heatran','Heatranite','Flash Fire','Modest',{hp:24,spa:32,spe:10},['Heat Wave','Earth Power','Flash Cannon','Protect']);
const mence=build('Salamence','Salamencite','Intimidate','Timid',{hp:2,spa:32,spe:32},['Hyper Voice','Draco Meteor','Tailwind','Protect']);
const king=build('Kingambit','Black Glasses','Defiant','Adamant',{hp:32,atk:32,spd:2},['Kowtow Cleave','Sucker Punch','Iron Head','Protect']);
const giraffe=build('Farigiraf','Mental Herb','Armor Tail','Quiet',{hp:32,spa:32,def:2},['Trick Room','Hyper Voice','Psychic','Helping Hand']);
const prim=build('Primarina','Leftovers','Liquid Voice','Modest',{hp:32,spa:32,spd:2},['Hyper Voice','Moonblast','Haze','Protect']);
const sneasler=build('Sneasler','White Herb','Unburden','Jolly',{hp:2,atk:32,spe:32},['Dire Claw','Close Combat','Acrobatics','Protect']);
const gold=structuredClone(original[5]);gold.item='Life Orb';gold.moves=['Make It Rain','Shadow Ball','Nasty Plot','Protect'];
const inc=structuredClone(original[3]);inc.moves=['Fake Out','Flare Blitz','Taunt','Parting Shot'];
const rilla=structuredClone(original[2]);rilla.moves=['Fake Out','Wood Hammer','Grassy Glide','Knock Off'];
const dondo=(ability,move='Ice Fang',form='Tatsugiri')=>{const d=structuredClone(original[0]);d.ability=ability;d.moves[2]=move;return d;};
const tatsu=(item,form='Tatsugiri',support=false)=>{const t=structuredClone(original[1]);t.species=form;t.item=item;if(item==='Choice Scarf')t.moves=['Draco Meteor','Muddy Water','Icy Wind','Dragon Pulse'];else if(support)t.moves=['Draco Meteor','Muddy Water','Taunt','Protect'];return t;};
const variants=[control,previous];
const add=(id,d,t,partners)=>variants.push(team(id,[structuredClone(d),structuredClone(t),...structuredClone(partners)]));
const fast=tatsu('Tatsugirinite'),fastDroopy=tatsu('Tatsugirinite','Tatsugiri-Droopy');
const U=dondo('Unaware');
const bulkyD={...structuredClone(U),evs:{hp:32,atk:0,def:2,spa:0,spd:32,spe:0},moves:['Order Up','Body Press','Wave Crash','Protect']};
const bulkyT={...structuredClone(fastDroopy),nature:'Bold',evs:{hp:32,atk:0,def:20,spa:14,spd:0,spe:0},moves:['Dragon Pulse','Chilling Water','Icy Wind','Protect']};
const sin=build('Sinistcha','Rocky Helmet','Hospitality','Bold',{hp:32,def:24,spd:10},['Matcha Gotcha','Rage Powder','Life Dew','Protect']);
const sinSap={...structuredClone(sin),moves:['Matcha Gotcha','Rage Powder','Strength Sap','Life Dew']};
const safeHeat={...structuredClone(heat),item:'Shuca Berry'};
const base=[rilla,inc,king,heat];
add('v2-curly-control',U,fast,base);
add('v2-droopy-control',U,fastDroopy,base);
const gliscor=structuredClone(original[4]), specs=structuredClone(original[5]), oldInc=structuredClone(original[3]), oldRilla=structuredClone(original[2]);
const waterVeil={...bulkyD,ability:'Water Veil'};
const latias=build('Latias','Mental Herb','Levitate','Timid',{hp:32,spa:12,spe:22},['Mist Ball','Tailwind','Heal Pulse','Recover']);
add('droopy-restored-original',U,fastDroopy,[oldRilla,oldInc,gliscor,specs]);
add('droopy-gliscor-heatran',U,fastDroopy,[rilla,inc,gliscor,heat]);
add('droopy-gholdengo-heatran',U,fastDroopy,[rilla,inc,specs,heat]);
add('droopy-gliscor-gholdengo',U,fastDroopy,[rilla,inc,gliscor,specs]);
add('droopy-gliscor-kingambit',U,fastDroopy,[rilla,inc,gliscor,king]);
add('droopy-latias-heatran',U,fastDroopy,[rilla,inc,latias,heat]);
add('droopy-sinistcha-heatran',U,fastDroopy,[rilla,inc,sin,heat]);
add('bodypress-original-unaware',bulkyD,fastDroopy,[oldRilla,oldInc,gliscor,specs]);
add('bodypress-original-waterveil',waterVeil,fastDroopy,[oldRilla,oldInc,gliscor,specs]);
add('bodypress-gliscor-heatran-waterveil',waterVeil,fastDroopy,[rilla,oldInc,gliscor,heat]);
add('bodypress-gliscor-gholdengo-bulky-tatsu',waterVeil,bulkyT,[rilla,oldInc,gliscor,specs]);
// Additional synthetic training diversity, no usage weights.
const rain2=seed('rain');rain2[3]=structuredClone(raichu);rain2[3].item='Magnet';
const dragon2=seed('dragon-artillery');dragon2[5]=structuredClone(mence);
const room2=seed('room');room2[0]=structuredClone(megaHeat);
const snow2=seed('balance');snow2[0]=structuredClone(fros);snow2[3]=structuredClone(whi);
training.push(team('rain-electric',rain2),team('dragon-mence',dragon2),team('room-heat',room2),team('snow-tailwind',snow2));
// Selection validation: prior benchmark only, not final test.
const validation=holdout;
// Previously used ladder final field, now a regression benchmark.
const a=seed('choice-holdout');a[2]=structuredClone(whi);a[4]=structuredClone(sneasler);
const b=seed('rain');b[3]=structuredClone(mence);b[5]=structuredClone(king);
const c=seed('balance');c[0]=structuredClone(megaHeat);c[3]=structuredClone(ninetales);
const d=seed('room');d[0]=structuredClone(floette);d[3]=structuredClone(sneasler);
const e=seed('vest');e[0]=structuredClone(fros);e[4]=structuredClone(whiHerb);
const finalField=[team('novel-dragon-offense',a),team('novel-rain-mence',b),team('novel-snow-heat',c),team('novel-fairy-room',d),team('novel-haze-vest',e)];
// Explicit coverage stressors; synthetic hypotheses, not claimed tournament teams.
const star=build('Staraptor','Staraptite','Intimidate','Jolly',{hp:2,atk:32,spe:32},['Close Combat','Brave Bird','Double-Edge','Protect']);
const regi=build('Regigigas','Silk Scarf','Slow Start','Adamant',{hp:32,atk:32,spd:2},['Double-Edge','Drain Punch','High Horsepower','Protect']);
const gra=build('Grafaiai','Focus Sash','Prankster','Jolly',{hp:32,atk:2,spe:32},['Doodle','Knock Off','Taunt','Protect']);
const starBalance=seed('balance');starBalance[0]=star;
const starGround=seed('commander');starGround[0]=star;starGround[1]=structuredClone(raichu);
const regiField=seed('toxic');regiField[0]=regi;regiField[2]=gra;regiField[1]=structuredClone(whiHerb);
const enduranceMirror=structuredClone(original);enduranceMirror[0]=structuredClone(bulkyD);enduranceMirror[1]=structuredClone(fastDroopy);
const targeted=[team('stress-staraptor-sneasler',starBalance),team('stress-staraptor-ground',starGround),team('stress-regigigas-doodle',regiField),team('stress-droopy-mirror',enduranceMirror)];
for(const t of [...training,...validation,...finalField,...targeted,...variants]){
 check(t);
 for(const s of t.sets)if(['assaultvest','choicescarf','choiceband','choicespecs'].includes(sd.items.get(s.item).id))assert(s.moves.every(m=>sd.moves.get(m).category!=='Status'),t.id+' restrictive item '+s.species);
}
const sig=t=>JSON.stringify(t.sets.map(s=>[s.species,s.item,s.ability,s.nature,s.evs,s.moves]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const trainSig=new Set([...training,...validation].map(sig));assert(finalField.every(t=>!trainSig.has(sig(t))),'final field leaks');
save('field',{training,validation,finalField:[...finalField,...targeted],scope:'synthetic teams, previously used benchmarks, equal matchup weights'});
save('variants',variants);
// Require the shared structural audit before any candidate evaluation.
execFileSync('python',['../research/shared/coverage_audit.py','--dex','../data/md/dex.json','--teams',out+'/variants.json','--field',out+'/field.json','--output',out+'/defense.json'],{stdio:'inherit'});
let total=0;
async function assess(candidates,opponents,n,phase){
 const jobs=[],pairs=[];
 for(const a of candidates)for(const b of opponents){
  const start=jobs.length;
  for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'cactus-structural-v1|'+phase+'|'+b.id+'|'+Math.floor(i/2)});}
  pairs.push({a:a.id,b:b.id,start,n});
 }
 const results=await runBattles(jobs,{workers:2,onProgress:(done,count)=>{if(done===count||done%256===0)console.log(phase,done,count);}});
 assert.equal(results.length,jobs.length);assert(results.every(Boolean));
 // Reproduce the exact capped job with the same seeds and players; only extend the safety cap.
 const replayed=[]; const dex=loadDex();
 for(let i=0;i<results.length;i++)if(results[i].endedBy==='turncap'){
  const job=jobs[i],first=results[i];
  const a=makePlayer(job.p1Player,dex,hash32(job.seed+'|p1'),undefined);
  const b=makePlayer(job.p2Player,dex,hash32(job.seed+'|p2'),undefined);
  const result=playBattle({p1:job.p1,p2:job.p2,players:[a.player,b.player],seed:job.seed,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});
  replayed.push({id:job.id,seed:job.seed,initial:first,extended:result});
  results[i]={...result,id:job.id};
 }
 save(phase+'-cap-replays',replayed);
 console.log(JSON.stringify({phase,cappedReplayed:replayed.length,unresolved:replayed.filter(r=>r.extended.endedBy==='turncap').length}));
 const rows=pairs.map(p=>{
  let wins=0,losses=0,ties=0,invalid=0,caps=0,coreBrought=0,mega=0;const brought=Array(6).fill(0),leads=Array(6).fill(0);
  for(let i=0;i<p.n;i++){const x=results[p.start+i],side=i%2?'p2':'p1',s=x[side];if(x.winner===side)wins++;else if(x.winner)losses++;else ties++;invalid+=x.p1.stats.invalid+x.p2.stats.invalid;caps+=Number(x.endedBy==='turncap');if(s.brought.includes(0)&&s.brought.includes(1))coreBrought++;if(s.stats.megaTurn!==null)mega++;for(const k of s.brought)brought[k]++;for(const k of s.leads)leads[k]++;}
  return {...p,wins,losses,ties,invalid,caps,coreBrought,mega,brought,leads,rate:(wins+.5*ties)/p.n};
 });
 total+=jobs.length;save(phase+'-rows',rows);
 assert(rows.every(x=>x.invalid===0&&x.caps===0),'invalid choices or turn caps; no promotion');
 return candidates.map(a=>{const rs=rows.filter(x=>x.a===a.id);return {id:a.id,score:rs.reduce((s,x)=>s+x.rate,0)/rs.length,worst:Math.min(...rs.map(x=>x.rate)),rows:rs};}).sort((a,b)=>b.score-a.score||b.worst-a.worst||a.id.localeCompare(b.id));
}

// Evaluate every candidate against all benchmark families rather than promoting on training alone.
const train=await assess(variants,training,24,'training');save('training-ranking',train);
const reg=await assess(variants,[...validation,...finalField],60,'regression');save('regression-ranking',reg);
const stress=await assess(variants,targeted,60,'targeted');save('targeted-ranking',stress);
// Independent core-free mode: force all four supporting slots, while opponents retain normal preview.
const forced=[];const dex=loadDex();
for(const t of variants)for(const o of targeted){let wins=0,ties=0;for(let i=0;i<12;i++){const swap=i%2===1,seed='ce-forced-v1|'+o.id+'|'+Math.floor(i/2),a=makePlayer({type:'heuristic'},dex,hash32(seed+'|p1'),undefined),b=makePlayer({type:'heuristic'},dex,hash32(seed+'|p2'),undefined);const player=swap?b.player:a.player;player.preview=()=> 'team 3456';const x=playBattle({p1:swap?o.sets:t.sets,p2:swap?t.sets:o.sets,players:[a.player,b.player],seed,assume:[a.assume,b.assume],maxTurns:180,keepLog:i<2});assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'forced selection invalid');assert(JSON.stringify(x[swap?'p2':'p1'].brought)==='[2,3,4,5]','forced selection mismatch');if(x.winner===(swap?'p2':'p1'))wins++;else if(!x.winner)ties++;if(i<2)save('forced-log-'+t.id+'-'+o.id+'-'+i,x);}forced.push({id:t.id,opponent:o.id,wins,ties,n:12,rate:(wins+.5*ties)/12});total+=12;}save('forced-selection',forced);
const ranked=variants.map(t=>{const a=train.find(x=>x.id===t.id),b=reg.find(x=>x.id===t.id);const c=stress.find(x=>x.id===t.id),f=forced.filter(x=>x.id===t.id),independent=f.reduce((z,x)=>z+x.rate,0)/f.length;return {id:t.id,score:.2*a.score+.25*b.score+.3*c.score+.15*independent+.1*Math.min(a.worst,b.worst,c.worst),training:a.score,regression:b.score,targeted:c.score,independent,worst:Math.min(b.worst,c.worst)};}).sort((a,b)=>b.score-a.score);
const winner=variants.find(t=>t.id===ranked[0].id);
save('summary',{scope:'structural stress and forced no-core comparison; no independent human field; not competitive certification',format:FORMAT_ID,pins:PINS,total,selected:winner,ranked,training:train,regression:reg,stress,forced,limitations:['Existing benchmark compositions reused with fresh seeds','Endurance-oriented manually designed candidates; not exhaustive','Preview policy may overcommit Commander; player selections differ']});
fs.writeFileSync(out+'/selected.txt',exportTeam(winner.sets));
console.log(JSON.stringify({total,selected:winner.id,sets:winner.sets,ranked,targeted:stress.map(x=>({id:x.id,score:x.score,worst:x.worst,rows:x.rows})),forced,regression:reg.map(x=>({id:x.id,score:x.score,worst:x.worst,rows:x.rows}))}));
