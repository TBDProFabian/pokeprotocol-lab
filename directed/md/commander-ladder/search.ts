// Isolated Commander gauntlet; never writes Discovery state or trains on observed rankings.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {importTeam,exportTeam,validateTeam,normalizeSet} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/commander-ladder',src='../directed/md/commander';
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
const U=dondo('Unaware'),W=dondo('Water Veil'),P=dondo('Unaware','Substitute'),E=dondo('Unaware','Earthquake');
const M=tatsu('Tatsugirinite'),S=tatsu('Choice Scarf'),F=tatsu('Focus Sash','Tatsugiri-Stretchy',true);
const D=tatsu('Tatsugirinite','Tatsugiri-Droopy'),Y=tatsu('Tatsugirinite','Tatsugiri-Stretchy');
add('heatran-taunt-pivot',U,M,[rilla,inc,whi,heat]);
add('heatran-kingambit',U,M,[rilla,inc,king,heat]);
add('heatran-gold-speed',U,M,[rilla,inc,whi,{...gold,item:'Metal Coat'}]);
add('heatran-redirect',U,S,[rilla,inc,giraffe,megaHeat]);
add('megaheat-whimsicott',U,S,[rilla,inc,whi,megaHeat]);
add('megaheat-waterveil',W,S,[rilla,inc,whi,megaHeat]);
add('megaheat-substitute',P,S,[rilla,inc,whi,megaHeat]);
add('megaheat-sash-taunt',U,F,[rilla,inc,whiHerb,megaHeat]);
add('megaheat-gold',U,S,[rilla,inc,gold,megaHeat]);
add('megaheat-gold-tailwind',U,S,[rilla,whi,gold,megaHeat]);
add('megaheat-farigiraf',U,F,[rilla,inc,giraffe,megaHeat]);
add('megamence-balance',U,S,[rilla,inc,gold,mence]);
add('megamence-heatran',U,S,[rilla,inc,heat,mence]);
add('megamence-waterveil',W,S,[rilla,inc,heat,mence]);
add('megamence-substitute',P,S,[rilla,inc,heat,mence]);
add('megamence-earthquake',E,S,[rilla,inc,heat,mence]);
add('megamence-raichu',U,S,[rilla,inc,raichu,mence]);
add('megamence-kingambit',U,F,[rilla,inc,king,mence]);
add('megatatsu-stretchy-heat',U,Y,[rilla,inc,whi,heat]);
add('megatatsu-droopy-heat',U,D,[rilla,inc,whi,heat]);
add('megatatsu-waterveil-heat',W,M,[rilla,inc,whi,heat]);
add('megatatsu-substitute-heat',P,M,[rilla,inc,whi,heat]);
add('megatatsu-kingambit-speed',U,M,[rilla,inc,whi,king]);
add('megatatsu-sneasler-heat',U,M,[rilla,inc,sneasler,heat]);
add('megatatsu-sneasler-gold',U,M,[rilla,inc,sneasler,gold]);
// Additional synthetic training diversity, no usage weights.
const rain2=seed('rain');rain2[3]=structuredClone(raichu);rain2[3].item='Magnet';
const dragon2=seed('dragon-artillery');dragon2[5]=structuredClone(mence);
const room2=seed('room');room2[0]=structuredClone(megaHeat);
const snow2=seed('balance');snow2[0]=structuredClone(fros);snow2[3]=structuredClone(whi);
training.push(team('rain-electric',rain2),team('dragon-mence',dragon2),team('room-heat',room2),team('snow-tailwind',snow2));
// Selection validation: prior benchmark only, not final test.
const validation=holdout;
// Novel compositions for a final test, disjoint from training and prior benchmarks.
const a=seed('choice-holdout');a[2]=structuredClone(whi);a[4]=structuredClone(sneasler);
const b=seed('rain');b[3]=structuredClone(mence);b[5]=structuredClone(king);
const c=seed('balance');c[0]=structuredClone(megaHeat);c[3]=structuredClone(ninetales);
const d=seed('room');d[0]=structuredClone(floette);d[3]=structuredClone(sneasler);
const e=seed('vest');e[0]=structuredClone(fros);e[4]=structuredClone(whiHerb);
const finalField=[team('novel-dragon-offense',a),team('novel-rain-mence',b),team('novel-snow-heat',c),team('novel-fairy-room',d),team('novel-haze-vest',e)];
for(const t of [...training,...validation,...finalField,...variants]){
 check(t);
 for(const s of t.sets)if(['assaultvest','choicescarf','choiceband','choicespecs'].includes(sd.items.get(s.item).id))assert(s.moves.every(m=>sd.moves.get(m).category!=='Status'),t.id+' restrictive item '+s.species);
}
const sig=t=>JSON.stringify(t.sets.map(s=>[s.species,s.item,s.ability,s.nature,s.evs,s.moves]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const trainSig=new Set([...training,...validation].map(sig));assert(finalField.every(t=>!trainSig.has(sig(t))),'final field leaks');
save('field',{training,validation,finalField,scope:'synthetic teams, observed rank informed, equal matchup weights'});
save('variants',variants);
let total=0;
async function assess(candidates,opponents,n,phase){
 const jobs=[],pairs=[];
 for(const a of candidates)for(const b of opponents){
  const start=jobs.length;
  for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'cactus-ladder-v3|'+phase+'|'+b.id+'|'+Math.floor(i/2)});}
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

const train=await assess(variants,training,20,'training');save('training-ranking',train);
const finalists=train.slice(0,6).map(x=>variants.find(t=>t.id===x.id));
for(const t of [control,previous])if(!finalists.some(x=>x.id===t.id))finalists.push(t);
const val=await assess(finalists,validation,80,'validation');
save('validation-ranking',val);
// Selection uses training plus validation and minimum matchup score, never novel final test.
const ranked=finalists.map(t=>{const a=train.find(x=>x.id===t.id),b=val.find(x=>x.id===t.id);return {id:t.id,score:.4*a.score+.5*b.score+.1*Math.min(a.worst,b.worst),training:a.score,validation:b.score};}).sort((a,b)=>b.score-a.score);
const winner=finalists.find(t=>t.id===ranked[0].id);
const comparisons=[winner,...[control,previous].filter(t=>t.id!==winner.id)];
const final=await assess(comparisons,finalField,100,'novel-final');
const report={scope:'synthetic heuristic validation, not actual ladder win rate',format:FORMAT_ID,pins:PINS,total,selected:winner,ranked,final,limitations:['Novel synthetic compositions, not independent human opponents','Commander required for this requested ladder deliverable, open-core research unchanged','No promotion solely on training score; final benchmark not used to tune selection']};
save('summary',report);fs.writeFileSync(out+'/selected.txt',exportTeam(winner.sets));
console.log(JSON.stringify({total,selected:winner.id,sets:winner.sets,ranked,final:final.map(x=>({id:x.id,score:x.score,worst:x.worst,rows:x.rows}))}));
