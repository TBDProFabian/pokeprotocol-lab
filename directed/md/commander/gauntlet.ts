// Isolated Commander gauntlet; never writes Discovery state or trains on observed rankings.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {importTeam,exportTeam,validateTeam,normalizeSet} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/commander',src='../directed/md/commander';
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
// Keep the three pre-existing holdout archetypes out of selection.
const variants=[team('cactus-v1-control',structuredClone(original))];
function variant(id,fn){const t=structuredClone(original);fn(t);assert.deepEqual(t.slice(0,2),original.slice(0,2),'core changed');variants.push(team(id,t));}
variant('gholdengo-specs-coverage',t=>{t[5].moves=['Make It Rain','Shadow Ball','Power Gem','Thunderbolt'];});
variant('gholdengo-life-orb-protect',t=>{t[5].item='Life Orb';t[5].moves=['Make It Rain','Shadow Ball','Power Gem','Protect'];});
variant('gholdengo-life-orb-plot',t=>{t[5].item='Life Orb';t[5].moves=['Make It Rain','Shadow Ball','Nasty Plot','Protect'];});
variant('heatran-for-gholdengo',t=>{t[5]=structuredClone(heat);});
variant('heatran-for-gliscor',t=>{t[4]=structuredClone(heat);});
variant('raichu-for-gliscor',t=>{t[4]=structuredClone(raichu);});
for(const t of [...training,...holdout,...variants])check(t);
const observed=read('../observations/md/2026-12-03-champions-usage-top20.json');
const fieldSpecies=new Set([...training,...holdout].flatMap(t=>t.sets.map(s=>sd.species.get(s.species).baseSpecies)));
const coverage=observed.ranks.map(x=>({...x,covered:fieldSpecies.has(x.species)}));
save('field',{scope:'synthetic compositions, ordinal snapshot only, equal matchup weights',training,holdout,coverage});
save('variants',variants);
let total=0;
async function assess(candidates,opponents,n,phase){
 const jobs=[],pairs=[];
 for(const a of candidates)for(const b of opponents){
  const start=jobs.length;
  for(let i=0;i<n;i++){const swap=i%2===1;jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'cactus-md-v1|'+phase+'|'+b.id+'|'+Math.floor(i/2)});}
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
const train=await assess(variants,training,40,'training');
save('training-ranking',train);
const challenger=variants.find(t=>t.id===train.find(x=>x.id!=='cactus-v1-control').id);
const final=await assess([variants[0],challenger],holdout,80,'holdout');
const report={scope:'synthetic heuristic gauntlet, not actual ladder win rate',format:FORMAT_ID,pins:PINS,total,coverage,training:train,holdout:final,challenger:challenger.id,limitations:['Top 20 is ordinal, not usage percentages or team composition data','Both Commander members fixed; lead and selection by heuristic, not human play','Fixed synthetic opponents and limited seeds; no statistical proof of improvement','Regigigas anecdote not used to overweight field']};
save('summary',report);
fs.writeFileSync(out+'/challenger.txt',exportTeam(challenger.sets));
console.log(JSON.stringify({total,coverage,training:train.map(x=>({id:x.id,score:x.score,worst:x.worst})),holdout:final,challenger:challenger.id}));
