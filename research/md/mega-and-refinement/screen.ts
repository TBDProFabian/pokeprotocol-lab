// Reproduce the archived tournament and compare the previously calibrated policy.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {analyzePreview} from '../src/engine/policy/preview.ts';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {validateTeam} from '../src/engine/sets.ts';
const read=p=>JSON.parse(fs.readFileSync('../'+p,'utf8'));
const dex=loadDex(),sd=PS.Dex.forFormat(FORMAT_ID);
assert(read('reports/md/migration-certification.json').passed);
const species=s=>sd.species.get(s.species).baseSpecies;
const leadPairs=[[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]];
function previewOrders(four){return leadPairs.map(([a,b])=>[four[a],four[b],...four.filter((_,i)=>i!==a&&i!==b)]);}
const typeChart=dex.data.typeChart;
function multiplier(attack,target){
 return target.types.reduce((product,type)=>product*(typeChart[attack]?.[type]??1),1);
}
function visibleMatchups(ourSets,opponent){
 const foes=opponent.sets.map(set=>{
  const base=dex.getSpecies(set.species);
  // Species at preview is public. Avoid reading the opposing items, moves, abilities or spreads.
  return {types:base.types,baseStats:base.baseStats};
 });
 return ourSets.map(set=>{
  const base=dex.getSpecies(set.species);
  const mega=set.item?dex.megaForStone(set.item,set.species):null;
  const moves=set.moves.map(name=>dex.getMove(name)).filter(Boolean);
  const useful=new Set(set.moves);
  const utility=(useful.has('Fake Out')||useful.has('Rage Powder')||useful.has('Follow Me')?.14:0)+
    (useful.has('Tailwind')||useful.has('Icy Wind')||useful.has('Trick Room')?.12:0)+
    (useful.has('Protect')||useful.has('Recover')||useful.has('Parting Shot')?.07:0);
  const versus=active=>foes.map(foe=>{
    const attack=Math.max(0,...moves.filter(move=>move.category!=='Status').map(move=>{
     const support=move.name==='Fake Out'||move.name==='Icy Wind';
     const atk=move.category==='Physical'?active.baseStats.atk:active.baseStats.spa;
     const def=move.category==='Physical'?foe.baseStats.def:foe.baseStats.spd;
     return Math.min(2.6,multiplier(move.type,foe)*(move.basePower||45)/105*
      (active.types.includes(move.type)?1.35:1)*Math.sqrt((atk+40)/(def+40))*(support?.65:1));
    }));
    const pressure=Math.max(...foe.types.map(type=>multiplier(type,active)));
    return {attack,pressure,speed:active.baseStats.spe>=foe.baseStats.spe?.08:0};
  });
  return {utility,base:versus(base),mega:mega?versus(mega):null};
 });
}
function selectPreview(team,opponent,coreBonus,mode){
 const matchups=visibleMatchups(team.sets,opponent);
 const opposingNames=new Set(opponent.sets.map(set=>species(set)));
 const antiSetup=['Primarina','Milotic','Toxapex','Froslass','Ninetales'].some(name=>opposingNames.has(name));
 const containsCommander=team.sets[1].ability==='Commander';
 let best=null;
 for(let a=0;a<3;a++)for(let b=a+1;b<4;b++)for(let c=b+1;c<5;c++)for(let d=c+1;d<6;d++){
  const four=[a,b,c,d];
  const hasD=four.includes(0),hasT=four.includes(1);
  if(mode==='partners'&&(hasD||hasT))continue;
  if(mode==='solo-dondozo'&&(!hasD||hasT))continue;
  if(mode==='solo-tatsu'&&(hasD||!hasT))continue;
  if(mode.startsWith('both-')&&(!hasD||!hasT))continue;
  const core=containsCommander&&a===0&&b===1;
  const possibleMegas=[null,...four.filter(slot=>matchups[slot].mega)];
  for(const megaSlot of possibleMegas){
   const rowsAt=(slots,foe,activeMega)=>slots.map(slot=>{
    const profile=matchups[slot];
    return (slot===activeMega?profile.mega:profile.base)[foe];
   });
   const foeCount=matchups[0].base.length;
   const coverage=matchups[0].base.reduce((sum,_,f)=>{
    const rows=rowsAt(four,f,megaSlot);
    const punish=Math.max(...rows.map(row=>row.attack));
    const safe=rows.filter(row=>row.pressure<=1).length;
    return sum+.26*punish+.10*safe-.14*Math.max(0,2-safe);
   },0)/foeCount;
   for(const order of previewOrders(four)){
    const lead=order.slice(0,2);
    const coreSlots=lead.filter(x=>x<2).length;
    if(mode==='both-lead'&&coreSlots!==2||mode==='both-back'&&coreSlots!==0||mode==='both-split'&&coreSlots!==1)continue;
    const commanderLead=core&&coreSlots===2;
    // A Commander opening uses base Tatsugiri even if it holds the stone.
    const leadMega=commanderLead&&megaSlot===1?null:megaSlot;
    const pressure=matchups[0].base.reduce((sum,_,f)=>{
     const rows=rowsAt(lead,f,leadMega);
     return sum+Math.max(...rows.map(row=>row.attack+row.speed))-
      .25*rows.reduce((p,row)=>p+Math.max(0,row.pressure-1),0);
    },0)/foeCount;
    const coreAdjustment=core?(antiSetup?-Math.abs(coreBonus):coreBonus):0;
    const score=coverage+pressure+lead.reduce((sum,slot)=>sum+matchups[slot].utility,0)+
     coreAdjustment*(commanderLead?1:.35);
    if(!best||score>best.score)best={score,order,megaSlot};
   }
  }
 }
 assert(best,'no available preview order');
 return best;
}



const modes=['both-lead','both-back','both-split','solo-dondozo','solo-tatsu','partners'];

const out='../reports/mega-and-refinement/';fs.mkdirSync(out,{recursive:true});
const field=read('prior-field/validated.json');
const ce=read('commander/candidates.json').candidates;
const control=ce.find(t=>t.id==='original-stall-bodypress-unaware');

const chimera=read('chimera/summary.json').selected;
assert(control&&chimera);
const modeSet=['both-lead','both-back','both-split','solo-dondozo','solo-tatsu','partners'];
const key=x=>[...x].sort((a,b)=>a-b).join(',');
const clone=(t,id,fn)=>{const c=structuredClone(t);c.id=id;fn(c.sets);return c;};

const make=(species,item,ability,nature,evs,moves)=>({species,name:species,item,ability,nature,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0,...evs},moves,level:50,gender:'',ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31}});
const secondaries=[
 make('Froslass','Froslassite','Cursed Body','Timid',{hp:32,spa:2,spe:32},['Blizzard','Aurora Veil','Haze','Protect']),
 make('Latias','Latiasite','Levitate','Timid',{hp:32,spa:2,spe:32},['Mist Ball','Tailwind','Recover','Protect']),
 make('Staraptor','Staraptite','Intimidate','Jolly',{hp:2,atk:32,spe:32},['Close Combat','Brave Bird','Tailwind','Protect'])
];
const builds=[control];
for(const secondary of secondaries){
 for(const slot of [2,5]){
  const id=secondary.species.toLowerCase()+'-slot-'+slot;
  const paired=clone(control,id+'-dual-mega',s=>{s[slot]=structuredClone(secondary);});
  builds.push(paired,clone(paired,id+'-sash-tatsu',s=>{s[1].item='Focus Sash';}));
 }
}
const idx=name=>chimera.sets.findIndex(s=>s.species===name);
const drago=idx('Regidrago'),heat=idx('Heatran'),sneas=idx('Sneasler');
assert(drago>=0&&heat>=0&&sneas>=0);
const discovery=[chimera,
 clone(chimera,'drago-dragon-fang',s=>{s[drago].item='Dragon Fang';}),
 clone(chimera,'drago-fang-protect',s=>{s[drago].item='Dragon Fang';s[drago].moves=s[drago].moves.map(m=>m==='Dragon Pulse'?'Protect':m);}),
 clone(chimera,'heatran-bulk',s=>{s[heat].evs.hp=32;s[heat].evs.spe=0;}),
 clone(chimera,'heatran-bulk-modest',s=>{s[heat].evs.hp=32;s[heat].evs.spe=0;s[heat].nature='Modest';}),
 clone(chimera,'sneasler-dire-claw',s=>{s[sneas].moves=s[sneas].moves.map(m=>m==='Gunk Shot'?'Dire Claw':m);}),
 clone(chimera,'sneasler-speed-8',s=>{s[sneas].evs.hp=24;s[sneas].evs.spe=8;}),
 clone(chimera,'sneasler-speed-16',s=>{s[sneas].evs.hp=16;s[sneas].evs.spe=16;})
];
function itemMatches(s){const item=dex.data.items.find(i=>i.id===sd.items.get(s.item).id);return !item?.megaStone||Object.keys(item.megaStone).some(k=>sd.species.get(k).id===sd.species.get(s.species).id);}
const coherent=t=>validateTeam(t.sets).ok&&t.sets.every(itemMatches);
const legalDiscovery=discovery.filter(coherent);
assert.equal(legalDiscovery.length,discovery.length,'unexpected illegal discovery candidate');
for(const t of builds){assert(coherent(t),t.id+' illegal');assert(t.sets[0].species==='Dondozo'&&species(t.sets[1])==='Tatsugiri'&&t.sets[1].ability==='Commander');}
const groups=new Map();for(const t of field){const e=t.id.split('/')[0],a=groups.get(e)||[];a.push(t);groups.set(e,a);}
const screen=[...groups.values()].flatMap(a=>a.sort((x,y)=>hash32('mega-refine-screen|'+x.id)-hash32('mega-refine-screen|'+y.id)).slice(0,2));
const wolfe=read('observations/md/2026-12-06-wolfe-battleroom-nejcp4rntu.json');screen.push(wolfe);
const shard=Number(process.env.SHARD||0),shards=Number(process.env.SHARDS||1);
const stream=fs.openSync(out+'rows-'+shard+'.jsonl','w');
let games=0;
function game(t,foe,mode,swap,i){
 const seed='mega-refine-v1|'+foe.id+'|'+i,side=swap?'p2':'p1';
 const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s),undefined));
 let order;
 if(mode!=='open'){const a=agents[swap?1:0].player,original=a.preview.bind(a);a.preview=info=>{original(info);order=selectPreview(t,{sets:info.oppTeam},0,mode).order;return 'team '+order.map(i=>i+1).join('');};}
 const x=playBattle({p1:swap?foe.sets:t.sets,p2:swap?t.sets:foe.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:i===0&&foe.id===wolfe.id});
 const player=x[side];assert(!order||key(order)===key(player.brought)&&key(order.slice(0,2))===key(player.leads));assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid '+seed+' '+t.id+' '+mode);
 fs.writeSync(stream,JSON.stringify({candidate:t.id,mode,foe:foe.id,seed,side,win:x.winner===side?1:x.winner?0:.5,brought:player.brought,lead:player.leads,megaTurn:player.stats.megaTurn??null})+'\n');games++;
 if(i===0&&foe.id===wolfe.id)fs.writeFileSync(out+t.id+'-'+mode+'-'+side+'.json',JSON.stringify(x));
}
for(const [i,foe] of screen.entries()){
 if(i%shards!==shard)continue;
 for(const t of builds)for(const mode of modeSet)for(const swap of [false,true])game(t,foe,mode,swap,0);
 for(const t of legalDiscovery)for(const swap of [false,true])game(t,foe,'open',swap,0);
}
fs.closeSync(stream);if(shard===0)fs.writeFileSync(out+'candidates.json',JSON.stringify({builds,discovery:legalDiscovery,foes:screen.map(t=>t.id),modes:modeSet},null,2));console.log({games,shard});
