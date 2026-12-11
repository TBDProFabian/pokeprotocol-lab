// Run from a certified, staged Champions Lab. All matchups are synthetic diagnostics.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {importTeam,exportTeam,normalizeSet,validateTeam,statPointProblems} from '../src/engine/sets.ts';
import {runBattles} from '../src/engine/runner.ts';

const [root, report, count='1', panel='007']=process.argv.slice(2);
assert(root&&report&&['1','2','4','8'].includes(count)&&['007','008'].includes(panel));
assert(process.env.POKEPROTOCOL_BATTLE_EVIDENCE==='1');
const cert=JSON.parse(fs.readFileSync('../reports/md/migration-certification.json','utf8'));
assert(cert.passed&&cert.format===FORMAT_ID&&cert.battleManifestSha256);
const read=name=>importTeam(fs.readFileSync(root+'/'+name+'-control.txt','utf8'));
const discovery=read('discovery'),curly=read('curly');
const seedField=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8'));
assert.equal(seedField.observed,false);
const spread=(hp=0,atk=0,def=0,spa=0,spd=0,spe=0)=>({hp,atk,def,spa,spd,spe});
const build=(species,item,ability,nature,evs,moves)=>normalizeSet({species,item,ability,nature,evs,moves,level:50});
const change=(sets,species,fields)=>sets.map(set=>set.species===species?{...set,...fields}:set);
const replace=(sets,species,value)=>sets.map(set=>set.species===species?value:set);
function move(sets,species,from,to) {
 const found=sets.find(s=>s.species===species);
 assert(found.moves.includes(from));
 return change(sets,species,{moves:found.moves.map(m=>m===from?to:m)});
}
const regi=sets=>change(sets,'Regidrago',{evs:spread(2,0,0,32,0,32)});
const arch=sets=>change(sets,'Archaludon',{nature:'Timid',evs:spread(8,0,0,32,0,26)});
const storm=sets=>change(sets,'Tatsugiri',{ability:'Storm Drain'});
const bulky=change(curly,'Tatsugiri',{nature:'Modest',evs:spread(32,0,2,32)});
const intermediate=change(curly,'Tatsugiri',{nature:'Modest',evs:spread(16,0,0,32,0,18)});
const substitute=sets=>move(sets,'Dondozo','Ice Fang','Substitute');
const speed=sets=>change(sets,'Dondozo',{evs:spread(16,12,0,0,14,24)});
const sash=sets=>change(sets,'Tatsugiri',{item:'Focus Sash'});
const latias=build('Latias','Latiasite','Levitate','Timid',spread(32,0,0,2,0,32),['Mist Ball','Dragon Pulse','Tailwind','Protect']);
const gyara=build('Gyarados','Gyaradosite','Intimidate','Jolly',spread(2,32,0,0,0,32),['Waterfall','Crunch','Dragon Dance','Protect']);
const replica=[
 build('Raichu','Raichunite Y','Lightning Rod','Timid',spread(32,0,14,0,6,14),['Protect','Fake Out','Zap Cannon','Focus Blast']),
 build('Staraptor','Staraptite','Intimidate','Jolly',spread(29,1,2,0,2,32),['Protect','Roost','Close Combat','Brave Bird']),
 build('Dondozo','Leftovers','Unaware','Adamant',spread(16,10,0,0,16,24),['Protect','Substitute','Order Up','Wave Crash']),
 build('Tatsugiri','Focus Sash','Commander','Timid',spread(0,0,2,32,0,32),['Protect','Draco Meteor','Muddy Water','Icy Wind']),
 build('Glimmora','Assault Vest','Toxic Debris','Timid',spread(31,0,1,1,1,32),['Power Gem','Mortal Spin','Earth Power','Sludge Bomb']),
 build('Heatran','Life Orb','Flash Fire','Modest',spread(3,0,0,31,0,32),['Protect','Flash Cannon','Earth Power','Heat Wave']),
];
let variants={
 discovery, 'discovery-regidrago':regi(discovery), 'discovery-archaludon':arch(discovery),
 'discovery-storm-drain':storm(discovery), 'discovery-combined':storm(arch(regi(discovery))),
 curly, bulky, intermediate, 'bulky-pulse':move(bulky,'Tatsugiri','Draco Meteor','Dragon Pulse'),
 'bulky-hydro':move(bulky,'Tatsugiri','Muddy Water','Hydro Pump'),
 'bulky-no-icy':move(bulky,'Tatsugiri','Icy Wind','Dragon Pulse'),
 'dozo-speed':speed(curly),'dozo-substitute':substitute(curly),'dozo-speed-sub':speed(substitute(curly)),
 'sash-only':sash(curly), 'sash-latias':replace(sash(curly),'Heatran',latias),
 'sash-latias-recover':replace(sash(curly),'Heatran',{...latias,moves:['Mist Ball','Dragon Pulse','Tailwind','Recover']}),
 'sash-gyarados':replace(sash(curly),'Heatran',gyara),
 'scarf-latias':replace(change(curly,'Tatsugiri',{item:'Choice Scarf',moves:['Draco Meteor','Muddy Water','Icy Wind','Hydro Pump']}),'Heatran',latias),
 'sash-staraptor':replace(sash(curly),'Heatran',replica[1]),'sash-raichu-y':replace(sash(curly),'Heatran',replica[0]),
 replica,'replica-glimmora-sash':change(change(replica,'Tatsugiri',{item:'Mental Herb'}),'Glimmora',{item:'Focus Sash'}),
 'replica-glimmora-herb':change(replica,'Glimmora',{item:'White Herb'}),
 'hybrid-speed-sub-latias':replace(speed(substitute(sash(curly))),'Heatran',latias),
};
if(panel==='008'){
 const keep=['discovery','discovery-regidrago','discovery-archaludon','discovery-storm-drain','discovery-combined',
  'curly','bulky','sash-only','sash-staraptor','sash-raichu-y','sash-latias','sash-gyarados',
  'dozo-speed','dozo-substitute'];
 variants={...Object.fromEntries(keep.map(k=>[k,variants[k]])),
  'dozo-water-veil':change(curly,'Dondozo',{ability:'Water Veil'}),
  'incineroar-lariat':move(curly,'Incineroar','Taunt','Darkest Lariat'),
  'sneasler-rock-tomb':move(curly,'Sneasler','Acrobatics','Rock Tomb'),
 };
}
const comparator=key=>key.startsWith('discovery')?'discovery':
 key.startsWith('replica-glimmora')?'replica':key.startsWith('bulky-')?'bulky':
 key==='sash-latias-recover'?'sash-latias':key.startsWith('sash-')&&key!=='sash-only'?'sash-only':'curly';
const trap=build('Gengar','Gengarite','Cursed Body','Timid',spread(32,0,0,2,0,32),['Shadow Ball','Perish Song','Protect','Disable']);
const ground=seedField.teams.find(t=>t.id==='commander');
const room=seedField.teams.find(t=>t.id==='room');
let opponents=[...seedField.teams.filter(t=>['rain','room','vest','fairy','dragon-artillery','commander','toxic'].includes(t.id)),
 {id:'perish-trap',sets:replace(room.sets,'Camerupt',trap)}];
if(panel==='008') {
 const make=(id,base,sets)=>({id,sets:sets??seedField.teams.find(t=>t.id===base).sets});
 opponents=[
  ...['balance','sun','choice-holdout'].map(id=>make(id,id)),
  ...opponents.filter(o=>['rain','room','fairy','commander','toxic','perish-trap'].includes(o.id))
   .map(o=>({id:o.id+'-altered',sets:[...o.sets.slice(1),o.sets[0]].map((set,i)=>
    i===0?{...set,nature:set.nature==='Hardy'?'Serious':'Hardy'}:set)})),
 ];
}
function legal(name,sets){
 const verdict=validateTeam(sets);assert(verdict.ok,name+': '+verdict.problems.join('; '));
 assert(sets.every(s=>!statPointProblems(s.evs).length&&Object.values(s.evs).reduce((a,b)=>a+b,0)===66),name+' invalid spread');
}
for(const [name,sets] of Object.entries(variants)){
 legal(name,sets);
 if(!name.startsWith('discovery'))assert(sets.some(s=>s.species==='Dondozo')&&sets.some(s=>s.species==='Tatsugiri'&&s.ability==='Commander'));
}
for(const o of opponents)legal(o.id,o.sets);
const statsBattle=new PS.Battle({formatid:FORMAT_ID,seed:[1,2,3,4]});
statsBattle.setPlayer('p1',{name:'replica',team:replica});
statsBattle.setPlayer('p2',{name:'control',team:ground.sets});
const replicaStats=statsBattle.p1.pokemon.map(p=>[p.maxhp,...['atk','def','spa','spd','spe'].map(k=>p.storedStats[k])]);
assert.deepEqual(replicaStats,[[167,99,89,110,106,158],[189,141,92,63,82,167],[241,143,135,76,101,79],
 [143,63,82,172,115,147],[189,67,111,151,102,151],[169,99,126,199,126,129]]);
const benchmarks={}, damage=[];
if(panel==='008') {
 for(const [key,sets] of Object.entries(variants)){
  const battle=new PS.Battle({formatid:FORMAT_ID,seed:[1,2,3,4]});
  battle.setPlayer('p1',{name:'candidate',team:sets});
  battle.setPlayer('p2',{name:'opponent',team:opponents[0].sets});
  benchmarks[key]=battle.p1.pokemon.map(p=>({species:p.species.name,hp:p.maxhp,
   stats:p.storedStats,scarfSpeed:p.item==='choicescarf'?Math.floor(p.storedStats.spe*1.5):null}));

  const targets=key.startsWith('discovery')?['Regidrago','Archaludon']:['Dondozo','Tatsugiri'];
  for(const opponent of opponents) {
   const duel=new PS.Battle({formatid:FORMAT_ID,seed:[1,2,3,4]});
   duel.setPlayer('p1',{name:'candidate',team:sets});
   duel.setPlayer('p2',{name:'opponent',team:opponent.sets});
   for(const defender of duel.p1.pokemon.filter(p=>targets.includes(p.species.name))) {
    for(const attacker of duel.p2.pokemon) for(const id of attacker.moves) {
     const move=duel.dex.getActiveMove(id);
     if(move.category==='Status'||!['Electric','Grass','Ground','Psychic','Fairy','Water'].includes(move.type)||
       move.multihit||move.damageCallback||move.basePowerCallback||move.onBasePower||!move.basePower)continue;
     move.willCrit=false;
     const rolls=Array.from({length:16},(_,i)=>{
      duel.randomizer=base=>duel.trunc(duel.trunc(base*(100-i))/100);
      const value=duel.actions.getDamage(attacker,defender,move,true);
      return typeof value==='number'?value:0;
     });
     damage.push({key,opponent:opponent.id,attacker:attacker.species.name,move:move.name,
      defender:defender.species.name,hp:defender.maxhp,min:Math.min(...rolls),max:Math.max(...rolls),
      koRolls:rolls.filter(value=>value>=defender.maxhp).length,
      attackerSpeed:attacker.storedStats.spe,defenderSpeed:defender.storedStats.spe});
    }
   }
  }
 }
}
const jobs=[], index=[];
for(const [name,sets] of Object.entries(variants))for(const opponent of opponents)
 for(let i=0;i<Number(count);i++)for(const side of ['p1','p2']){
  const seed='assignment-'+panel+'|'+opponent.id+'|'+i;
  index.push({name,opponent:opponent.id,seed,side});
  jobs.push({id:jobs.length,p1:side==='p1'?sets:opponent.sets,p2:side==='p2'?sets:opponent.sets,
   p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed,keepLog:true});
 }
const results=await runBattles(jobs,{workers:2});
assert.equal(results.length,jobs.length);
const rows=results.map((r,i)=>{
 assert.equal(r.id,i);
 const row=index[i], s=r[row.side];
 const logs=r.log??[];
 const eventFor=(tag,check=()=>true)=>logs.some(l=>l.startsWith('|'+tag+'|'+row.side)&&check(l));
 const rejected=r.evidence?.events.filter(e=>!e.accepted||e.kind==='fallback').length;
 const valid=r.evidence?.selectionVerified===true && rejected===0 && r.p1.stats.invalid+r.p2.stats.invalid===0 &&
   ['win','tie'].includes(r.evidence.termination);
 return {...row,valid,rejected,termination:r.evidence?.termination,points:r.endedBy==='tie'?.5:r.winner===row.side?1:0,
  brought:s.brought,leads:s.leads,survivors:s.left,megaTurn:s.stats.megaTurn,
  commander:eventFor('-activate',l=>l.includes('Commander')),faints:logs.filter(l=>l.startsWith('|faint|'+row.side)).length};
});
const lookup=new Map(rows.map(r=>[JSON.stringify([r.name,r.opponent,r.seed,r.side]),r]));
const comparisons=Object.keys(variants).filter(n=>!['curly','discovery'].includes(n)).map(name=>{
 const reference=comparator(name);
 const pairs=rows.filter(r=>r.name===name).map(r=>[r,lookup.get(JSON.stringify([reference,r.opponent,r.seed,r.side]))]);
 const complete=pairs.filter(([a,b])=>a.valid&&b.valid);
 const sum=(fn)=>complete.reduce((n,x)=>n+fn(...x),0);
 return {name,reference,validPairs:complete.length,expectedPairs:pairs.length,points:sum(a=>a.points),
  referencePoints:sum((a,b)=>b.points),difference:complete.length?sum((a,b)=>a.points-b.points)/complete.length:null};
});
fs.writeFileSync(report,JSON.stringify({scope:'bounded synthetic diagnostics; no independent promotion evidence',certificate:cert.fingerprint,
 seedFieldSha256:createHash('sha256').update(fs.readFileSync('../data/md/synthetic-seeds.json')).digest('hex'),
 games:rows.length,valid:rows.filter(r=>r.valid).length,replicaStats,variants,comparisons,benchmarks,damage,
 imports:panel==='008'?Object.fromEntries(Object.entries(variants).map(([k,t])=>[k,exportTeam(t)])):undefined,rows},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({games:rows.length,valid:rows.filter(r=>r.valid).length,comparisons},null,2));
