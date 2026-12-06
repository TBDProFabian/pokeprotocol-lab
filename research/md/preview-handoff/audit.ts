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
  if(mode==='adaptive-partners'&&a<2)continue;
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
    const commanderLead=core&&lead.includes(0)&&lead.includes(1);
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


const shard=Number(process.env.SHARD||0),shards=Number(process.env.SHARDS||1);
const out='../reports/commander-preview-audit';fs.mkdirSync(out,{recursive:true});
const stream=fs.openSync(out+'/rows-'+shard+'.jsonl','w');
const key=x=>[...x].sort((a,b)=>a-b).join(',');
let games=0,errors=0;
function run(foe,swap,seed,mode,order=null){
 const side=swap?'p2':'p1',p1=swap?foe.sets:candidate.sets,p2=swap?candidate.sets:foe.sets;
 const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s),undefined));
 const own=agents[swap?1:0].player,original=own.preview.bind(own);
 let trace;
 own.preview=info=>{
   const draw=rng(hash32(seed+'|'+side))();
   const scored=analyzePreview(dex,info,draw);
   const initial=original(info); // keep the same RNG consumption in every arm
   const parsed=initial.replace(/^team\s*/,'').split('').map(x=>Number(x)-1);
   assert.equal(key(parsed.slice(0,2)),key(scored.chosen.slice(0,2)));
   const pair=scored.leadScores.find(r=>key(r.pair)==='0,1');
   const reset=info.oppTeam.some(s=>s.moves.some(m=>['haze','clearsmog','psychup'].includes(m.toLowerCase().replace(/[^a-z]/g,'')))||s.ability==='Unaware'||s.item==='Mirror Herb');
   // The published preview model scores leads once, using a fixed Commander bonus and deterministic sorted ties.
   trace={chosen:scored.chosen,leadScores:scored.leadScores,bringStrategy:scored.myStrategy,opponentStrategy:scored.oppStrategy,chosenMega:scored.chosenMega,coreBonus:pair?(reset?.22:.48)*1.7:0,reset};
   if(mode==='adaptive')order=selectPreview(candidate,{sets:info.oppTeam},calibration.frozen.bonus,'adaptive').order;
   if(mode==='partners')order=selectPreview(candidate,{sets:info.oppTeam},calibration.frozen.bonus,'adaptive-partners').order;
   if(!order)return initial;
   return 'team '+order.map(i=>i+1).join('');
 };
 const result=playBattle({p1,p2,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:false});
 const player=result[side],invalid=result.p1.stats.invalid+result.p2.stats.invalid;
 if(invalid||result.endedBy==='turncap'||(order&&key(player.leads)!==key(order.slice(0,2)))||(order&&key(player.brought)!==key(order)))errors++;
 const row={opponent:foe.id,side,seed,mode,order:player.brought,lead:player.leads,win:result.winner===side?1:result.winner?0:.5,invalid,endedBy:result.endedBy,trace:mode==='baseline'?trace:undefined};
 fs.writeSync(stream,JSON.stringify(row)+'\n');games++;return row;
}
for(const [i,foe] of field.entries()){
 if(i%shards!==shard)continue;
 const seed='md-top16-v1|Commander|'+foe.id;
 for(const swap of [false,true]){
   const baseline=run(foe,swap,seed,'baseline');
   run(foe,swap,seed,'adaptive');
   run(foe,swap,seed,'partners');
   for(const order of previewOrders([...baseline.order].sort((a,b)=>a-b)))run(foe,swap,seed,'fixed-'+key(order.slice(0,2)),order);
 }
}
fs.closeSync(stream);console.log({shard,games,errors,field:field.length,frozen:calibration.frozen});
assert.equal(errors,0,'invalid or capped audit games; no conclusions');
