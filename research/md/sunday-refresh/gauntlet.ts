import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {normalizeSet,validateTeam} from '../src/engine/sets.ts';
const read = path => JSON.parse(fs.readFileSync('../'+path,'utf8'));
const dex = loadDex(), sd = PS.Dex.forFormat(FORMAT_ID);
assert(read('reports/md/migration-certification.json').passed);
const out = '../reports/md-sunday/';
const shard = Number(process.env.SHARD), shards = Number(process.env.SHARDS);
const entrants = read('reports/md-sunday/entrants.json');
const discovery = read('chimera/summary.json').selected.sets;
const candidates=read('commander/candidates.json').candidates;
const ce=candidates.filter(t=>t.id.startsWith('original-stall-bodypress-'));
assert.equal(ce.length,3);
const commander=ce.find(t=>t.id==='original-stall-bodypress-unaware').sets;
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
 field.push({id:row.id,event:row.event,place:row.place,sets,sources});
}
assert(field.length>0 && validateTeam(discovery).ok && validateTeam(commander).ok);
if(shard===0){
 fs.writeFileSync(out+'validated.json',JSON.stringify(field));
 fs.writeFileSync(out+'excluded.json',JSON.stringify(exclusions));
}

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

const raw=read('reports/md-sunday/raw-entrants.json'),prior=read('reports/md-previous/raw-entrants.json');
function signature(t){return JSON.stringify(t.roster.map(p=>[p.id,p.item??'',p.ability??'',p.nature??'', [...(p.attacks??[])].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
const previous=new Map(prior.map(t=>[t.id,t]));
const changed=new Set(raw.filter(t=>!previous.has(t.id)||signature(t)!==signature(previous.get(t.id))).map(t=>t.id));
const half=field.filter(t=>changed.has(t.id));
const cut=field.filter(t=>t.place<=16);
const freshCut=cut.filter(t=>changed.has(t.id)||!(previous.get(t.id)?.place<=16));
if(shard===0)fs.writeFileSync(out+'delta.json',JSON.stringify({previous:prior.length,published:raw.length,valid:field.length,freshPublished:changed.size,newHalf:half.map(t=>({id:t.id,event:t.event,place:t.place,sets:t.sets})),newCut:freshCut.map(t=>t.id),excluded:exclusions},null,2));
const stream=fs.openSync(out+'battles-'+shard+'.jsonl','w');
let index=0,games=0;
const key=x=>[...x].sort((a,b)=>a-b).join(',');
const modes=['both-lead','both-back','both-split','solo-dondozo','solo-tatsu','partners'];
function fixture(a,b,mode='open',scope='new-top16-league'){
 if(index++%shards!==shard)return;
 const seed='sunday-refresh-v1|'+a.id+'|'+b.id;
 for(const [home,away,swap] of [[a,b,false],[b,a,true]]){
  const agents=['p1','p2'].map(side=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+side),undefined));
  let planned;
  if(mode!=='open'){
    const agent=agents[swap?1:0].player, original=agent.preview.bind(agent);
    agent.preview=info=>{
      original(info);planned=selectPreview(a,{sets:info.oppTeam},0,mode).order;
      return 'team '+planned.map(i=>i+1).join('');
    };
  }
  const r=playBattle({p1:home.sets,p2:away.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:false});
  const invalid=r.p1.stats.invalid+r.p2.stats.invalid, player=r[swap?'p2':'p1'];
  if(invalid||r.endedBy==='turncap'||(planned&&(key(player.leads)!==key(planned.slice(0,2))||key(player.brought)!==key(planned))))throw Error('invalid/capped/preview mismatch '+seed+' '+mode);
  const winner=r.winner==='p1'?home.id:r.winner==='p2'?away.id:null;
  fs.writeSync(stream,JSON.stringify({scope,candidate:a.id,opponent:b.id,event:b.event,mode,home:home.id,away:away.id,seed,winner,endedBy:r.endedBy,invalid,leads:[r.p1.leads,r.p2.leads],four:[r.p1.brought,r.p2.brought]})+'\n');games++;
 }
}
for(const t of half)fixture({id:'corrected-chimera',sets:discovery},t,'open','new-tophalf-discovery');
for(const t of freshCut)for(const c of ce)for(const mode of modes)fixture(c,t,mode,'new-top16-commander');
const newIds=new Set(freshCut.map(t=>t.id));
for(let i=0;i<cut.length;i++)for(let j=i+1;j<cut.length;j++)if(newIds.has(cut[i].id)||newIds.has(cut[j].id))fixture(cut[i],cut[j]);
fs.closeSync(stream);
console.log(JSON.stringify({published:raw.length,validated:field.length,newHalf:half.length,newCut:freshCut.length,totalTop16:cut.length,shard,games}));
