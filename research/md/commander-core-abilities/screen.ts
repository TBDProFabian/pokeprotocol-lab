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
const field=read('prior-field/validated.json');
const beta=read('commander/reports/commander-beta/shortlist.json');
const candidate=beta.finalists.find(t=>t.id==='role-seed-1-0-3');
const calibration=read('commander/reports/commander-beta/preview-calibration.json');
assert(candidate&&validateTeam(candidate.sets).ok&&Number.isFinite(calibration.frozen.bonus));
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
const old=read('structural/reports/commander-structural/summary.json').selected;
const gliscor={species:'Gliscor',name:'Gliscor',ability:'Poison Heal',item:'Toxic Orb',nature:'Careful',level:50,gender:'M',ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31},evs:{hp:32,atk:19,def:0,spa:0,spd:15,spe:0},moves:['Toxic','Knock Off','High Horsepower','Protect']};
const base=structuredClone(candidate);base.sets[5]=structuredClone(old.sets.find(x=>x.species==='Gholdengo'));base.id='beta-gholdengo';
const g=structuredClone(base);g.id='beta-gliscor';g.sets[4]=structuredClone(gliscor);
const original=structuredClone(old);original.id='original-stall-bodypress';original.sets[5]=structuredClone(gliscor);original.sets[3].moves=original.sets[3].moves.map(m=>m==='Taunt'?'Snarl':m);original.sets[0].moves=['Order Up','Body Press','Wave Crash','Protect'];original.sets[0].evs={hp:32,atk:0,def:2,spa:0,spd:32,spe:0};
const candidates=[candidate,old];
for(const t of [base,g,original])for(const ability of ['Unaware','Oblivious','Water Veil']){
 const c=structuredClone(t);c.id=t.id+'-'+ability.toLowerCase().replaceAll(' ','-');c.sets[0].ability=ability;candidates.push(c);
}
for(const c of candidates){
 assert(c.sets.filter(s=>species(s)==='Dondozo').length===1&&c.sets.filter(s=>species(s)==='Tatsugiri'&&s.ability==='Commander').length===1,c.id+' violates CE core');
 assert(validateTeam(c.sets).ok,c.id+' illegal');
}
const grouped=new Map();for(const t of field){const event=t.id.split('/')[0];const a=grouped.get(event)||[];a.push(t);grouped.set(event,a);}
const screen=[...grouped.values()].flatMap(a=>a.sort((x,y)=>hash32('ce-mode-screen|'+x.id)-hash32('ce-mode-screen|'+y.id)).slice(0,3));
const shard=Number(process.env.SHARD||0),shards=Number(process.env.SHARDS||1),out='../reports/commander-core-abilities';
fs.mkdirSync(out,{recursive:true});const stream=fs.openSync(out+'/rows-'+shard+'.jsonl','w');
let games=0;
const key=x=>[...x].sort((a,b)=>a-b).join(',');
for(const [i,foe] of screen.entries()){
 if(i%shards!==shard)continue;
 const seed='ce-core-abilities-v1|'+foe.id;
 for(const c of candidates)for(const mode of modes)for(const swap of [false,true]){
  const side=swap?'p2':'p1';
  const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s),undefined));
  const own=agents[swap?1:0].player,original=own.preview.bind(own);let order;
  own.preview=info=>{original(info);order=selectPreview(c,{sets:info.oppTeam},0,mode).order;return 'team '+order.map(i=>i+1).join('');};
  const x=playBattle({p1:swap?foe.sets:c.sets,p2:swap?c.sets:foe.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:false});
  const player=x[side];assert(order&&key(player.leads)===key(order.slice(0,2))&&key(player.brought)===key(order));
  assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid battle '+c.id+' '+mode+' '+seed);
  fs.writeSync(stream,JSON.stringify({candidate:c.id,opponent:foe.id,event:foe.id.split('/')[0],side,seed,mode,win:x.winner===side?1:x.winner?0:.5,lead:player.leads,brought:player.brought,mega:player.stats.megaTurn!==null})+'\n');games++;
 }
}
fs.closeSync(stream);if(shard===0)fs.writeFileSync(out+'/candidates.json',JSON.stringify({candidates,screen:screen.map(x=>x.id),modes},null,2));console.log({shard,games,screen:screen.length,candidates:candidates.length});
