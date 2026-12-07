import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {assessSet,roleProblems} from './discovery_usage_gate.ts';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {normalizeSet,validateTeam,exportTeam} from '../src/engine/sets.ts';
const read = path => JSON.parse(fs.readFileSync('../'+path,'utf8'));
const dex = loadDex(), sd = PS.Dex.forFormat(FORMAT_ID);
assert(read('reports/md/migration-certification.json').passed);
const directed=process.env.EXPERIMENT==='commander';
const out='../reports/staged-'+(directed?'commander':'discovery')+'/';fs.mkdirSync(out,{recursive:true});

const entrants = read('reports/md-sunday/entrants.json');
const discovery = read('chimera/summary.json').selected.sets;
const usageGate=read('discovery/reports/discovery-usage/usage.json');
assert(usageGate.regulation==='M-D'&&usageGate.threshold===1&&usageGate.comparison==='below');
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
 field.push({id:row.id,event:row.event,place:row.place,sets,sources,inferred:row.roster.map(p=>p.inferred||[])});
}
assert(field.length>0 && validateTeam(discovery).ok);
{
 fs.writeFileSync(out+'validated.json',JSON.stringify(field));
 fs.writeFileSync(out+'excluded.json',JSON.stringify(exclusions));
}

const save=(name,value)=>fs.writeFileSync(out+name+'.json',JSON.stringify(value,null,2)+'\n');
const setKey=s=>JSON.stringify([s.species,s.ability,s.item,s.nature,s.evs,[...s.moves].sort()]);
const sig=t=>t.sets.map(setKey).sort().join('|');
const species=s=>sd.species.get(s.species).baseSpecies;
const roster=t=>t.sets.map(species).sort().join('|');
const active=s=>directed?roleProblems(s,m=>sd.moves.get(m)).length===0:assessSet(s,usageGate,m=>sd.moves.get(m)).status==='active';
function legal(sets){
 return sets.length===6&&new Set(sets.map(species)).size===6&&new Set(sets.filter(s=>s.item).map(s=>s.item)).size===sets.filter(s=>s.item).length&&sets.every(s=>s.moves.length===4&&new Set(s.moves).size===4&&Object.values(s.evs).reduce((a,b)=>a+b,0)===66&&Object.values(s.evs).every(v=>Number.isInteger(v)&&v>=0&&v<=32))&&validateTeam(sets).ok;
}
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



const qualityRejects={},dependencyFlags={};
function compatibleItem(set,name){const item=sd.items.get(name);const entry=dex.data.items.find(i=>i.id===item.id);if(!entry?.megaStone)return true;return Object.keys(entry.megaStone).some(holder=>sd.species.get(holder).id===sd.species.get(set.species).id);}
function coherence(sets){
 const problems=[];
 const terrain={
  electricseed:['electricterrain','electricsurge','hadronengine'],
  grassyseed:['grassyterrain','grassysurge'],
  psychicseed:['psychicterrain','psychicsurge'],
  mistyseed:['mistyterrain','mistysurge']
 };
 const key=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const triggers=new Set();
 for(const s of sets){
  triggers.add(key(s.ability));
  for(const m of s.moves)triggers.add(key(m));
  const mega=s.item?dex.megaForStone(s.item,s.species):null;
  if(mega)for(const a of Object.values(mega.abilities))triggers.add(key(a));
 }
 for(const s of sets){
  const item=key(s.item),moves=s.moves.map(key);
  if(!compatibleItem(s,s.item))problems.push('Mega Stone does not match its holder');
  if(moves.includes('risingvoltage')&&!['electricterrain','electricsurge','hadronengine'].some(t=>triggers.has(t)))dependencyFlags['Rising Voltage without allied Electric Terrain']=(dependencyFlags['Rising Voltage without allied Electric Terrain']||0)+1;
  if(item==='assaultvest'&&s.moves.some(m=>sd.moves.get(m).category==='Status'))problems.push('assault vest status move');
  if(['choicescarf','choiceband','choicespecs'].includes(item)&&moves.includes('protect')&&!moves.some(m=>['trick','switcheroo'].includes(m)))
   problems.push('choice-lock Protect without item removal plan');
  if(terrain[item]&&!terrain[item].some(t=>triggers.has(t)))
   problems.push('terrain seed without own setter; opponent-dependent activation requires separate evidence');
 }
 return problems;
}

const clean=field.filter(t=>legal(t.sets));
const priorIds=new Set(read('reports/md-previous/raw-entrants.json').map(t=>t.event));
const train=clean.filter(t=>priorIds.has(t.event)),hold=clean.filter(t=>!priorIds.has(t.event));
assert(train.length&&hold.length,'need separate new-event field');
const priorCE=read('commander/candidates.json').candidates;
const wolfe=read('observations/md/2026-12-06-wolfe-battleroom-nejcp4rntu.json');
const group=new Map();for(const t of train){const a=group.get(t.event)||[];a.push(t);group.set(t.event,a);}
const rr=rng(hash32('staged-v1|'+directed)),draw=a=>a[Math.floor(rr()*a.length)];
const modes=directed?['both-lead','both-back','both-split','solo-dondozo','solo-tatsu','partners']:['open'];
const seedTeams=directed?priorCE.filter(t=>t.sets[0].species==='Dondozo'&&t.sets[1].ability==='Commander'):[{id:'corrected-chimera-control',sets:discovery}];
const control=directed?seedTeams.find(t=>t.id==='original-stall-bodypress-unaware'):seedTeams[0];
assert(control);
const donorMap=new Map();for(const t of [...train,...seedTeams,wolfe])for(const s of t.sets)if(active(s))donorMap.set(setKey(s),s);
const donors=[...donorMap.values()];
const core=s=>['Dondozo','Tatsugiri'].includes(species(s));
const coreOK=s=>!directed||(species(s[0])==='Dondozo'&&species(s[1])==='Tatsugiri'&&s[1].ability==='Commander'&&s.slice(2).every(x=>!core(x)));
const seen=new Set(),all=[];
const identity=t=>createHash('sha256').update(sig(t)).digest('hex');
const structure=t=>JSON.stringify(t.sets.map(s=>[s.species,s.ability,s.item,[...s.moves].sort()]));
function accept(t){
 if(!legal(t.sets)||!coreOK(t.sets)||!t.sets.every(active)||seen.has(sig(t)))return false;
 const errors=coherence(t.sets);if(errors.length){for(const e of errors)qualityRejects[e]=(qualityRejects[e]||0)+1;return false;}
 t.hash=identity(t);seen.add(sig(t));all.push(t);return true;
}
for(const t of seedTeams)accept(structuredClone(t));
if(!directed)for(const t of train)accept({...t,id:'entrant-'+t.id});
const natureNames=dex.data.natures.map(n=>n.name).filter(Boolean);
const itemNames=dex.data.items.map(i=>i.name).filter(Boolean);
function mutation(sets,phase){
 const slot=Math.floor(rr()*6),s=sets[slot],same=donors.filter(d=>species(d)===species(s));
 const ops=phase==='stats'?['stats','nature']:phase==='sets'?['move','item','ability','nature']:['swap','swap','set','move','item','ability','stats','nature'];
 const op=draw(ops);
 if(op==='swap'||op==='set'){
  const pool=op==='set'||directed&&slot<2?same:donors.filter(d=>!directed||!core(d));
  if(!pool.length)return null;
  sets[slot]=structuredClone(draw(pool));
 }else if(op==='move'){
  const options=directed?dex.getSpecies(s.species).learnset.map(m=>dex.getMove(m)?.name).filter(Boolean):same.flatMap(d=>d.moves);
  const available=[...new Set(options)].filter(m=>!s.moves.includes(m));if(!available.length)return null;s.moves[Math.floor(rr()*4)]=draw(available);
 }else if(op==='item'){
  const options=(directed?itemNames:same.map(d=>d.item)).filter(i=>compatibleItem(s,i));if(!options.length)return null;s.item=draw(options);
 }else if(op==='ability'){
  const options=Object.values(dex.getSpecies(s.species).abilities);if(directed&&slot===1)s.ability='Commander';else s.ability=draw(options);
 }else if(op==='nature'){
  const options=directed?natureNames:same.map(d=>d.nature);if(!options.length)return null;s.nature=draw(options);
 }else{
  const from=stats.filter(k=>s.evs[k]>0),a=draw(from),to=stats.filter(k=>k!==a&&s.evs[k]<32);if(!to.length)return null;
  const b=draw(to),n=Math.min(draw([1,2,4,8]),s.evs[a],32-s.evs[b]);s.evs[a]-=n;s.evs[b]+=n;
 }
 // Explicit form and ability variation for CE core, never change Commander.
 if(directed&&phase==='roster'&&slot===1&&rr()<.3){
  const forms=dex.data.species.filter(x=>!x.isMega&&x.baseId==='tatsugiri'&&Object.values(x.abilities).includes('Commander'));
  if(forms.length){sets[slot].species=draw(forms).name;sets[slot].name=sets[slot].species;sets[slot].ability='Commander';}
 }
 return {slot,op};
}
function children(parents,phase,count,label){
 const result=[];
 for(let i=0;i<count;i++){
  for(let tries=0;tries<600;tries++){
   const parent=draw(parents),sets=structuredClone(parent.sets),changes=[];
   const n=phase==='roster'?1+Math.floor(rr()*3):1;
   for(let j=0;j<n;j++){const m=mutation(sets,phase);if(m)changes.push(m);}
   const child={id:label+'-child-'+i,parent:parent.id,parentHash:identity(parent),sets,changes};
   if(phase==='stats')assert(structure(child)===structure(parent),'stat phase changed frozen structure');
   if(changes.length&&accept(child)){result.push(child);break;}
  }
 }
 assert(result.length>=Math.min(4,count),label+' insufficient coherent children');
 return result;
}
if(directed){children(seedTeams,'roster',24,'initial-core');}
else {
 for(let i=0;i<24;i++){for(let j=0;j<500;j++){const t={id:'recombined-'+i,sets:Array.from({length:6},()=>structuredClone(draw(donors)))};if(accept(t))break;}}
}
assert(all.length>=6);
function sample(label,limit){
 const a=[...group.values()].flatMap(v=>[...v].sort((x,y)=>hash32(label+'|'+x.id)-hash32(label+'|'+y.id)).slice(0,1));
 return a.sort((x,y)=>hash32(label+'|'+x.id)-hash32(label+'|'+y.id)).slice(0,limit);
}
const profile=t=>{const names=new Set(t.sets.map(species));return ['Primarina','Milotic','Toxapex','Froslass','Ninetales','Dondozo','Registeel','Regirock'].some(n=>names.has(n))?'reset-or-stall':'other';};
const slotkey=x=>[...x].sort((a,b)=>a-b).join(',');
let total=0;
function play(t,foe,mode,label,index,swap){
 const seed='staged-v1|'+label+'|'+foe.id+'|'+index,side=swap?'p2':'p1';
 const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s),undefined));
 let order;
 if(mode!=='open'){
  const agent=agents[swap?1:0].player,original=agent.preview.bind(agent);
  agent.preview=info=>{original(info);order=selectPreview(t,{sets:info.oppTeam},0,mode).order;return 'team '+order.map(i=>i+1).join('');};
 }
 const x=playBattle({p1:swap?foe.sets:t.sets,p2:swap?t.sets:foe.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:index===0&&foe.id===wolfe.id});
 const player=x[side];assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid/cap '+seed+' '+t.id);
 if(order)assert(slotkey(order)===slotkey(player.brought)&&slotkey(order.slice(0,2))===slotkey(player.leads),'preview mismatch');
 total++;return {candidate:t.id,foe:foe.id,event:foe.event??'named',profile:profile(foe),mode,seed,side,result:x.winner===side?1:x.winner?0:.5,brought:player.brought,lead:player.leads,mega:player.stats.megaTurn!==null};
}
function evaluate(teams,foes,label,choose=()=>modes,n=1){
 const rows=[];for(const t of teams)for(const foe of foes)for(const mode of choose(t,foe))for(let i=0;i<n;i++)for(const swap of [false,true])rows.push(play(t,foe,mode,label,i,swap));
 save(label+'-rows',rows);
 const rank=teams.map(t=>{const rs=rows.filter(x=>x.candidate===t.id),groups=new Map();for(const x of rs){const a=groups.get(x.event)||[];a.push(x.result);groups.set(x.event,a);}
 const eventRates=[...groups.values()].map(a=>a.reduce((s,x)=>s+x,0)/a.length),mean=eventRates.reduce((s,x)=>s+x,0)/eventRates.length,worst=Math.min(...eventRates);
 return {id:t.id,hash:identity(t),mean,worst,score:.8*mean+.2*worst,games:rs.length,bringRate:t.sets.map((_,i)=>rs.filter(x=>x.brought.includes(i)).length/rs.length),coreBring:directed?rs.filter(x=>x.brought.includes(0)&&x.brought.includes(1)).length/rs.length:null};
 }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 return {rank,rows};
}
function elite(rank,teams,n){
 const byId=new Map(teams.map(t=>[t.id,t])),counts=new Map(),retained=[];
 for(const x of rank){const t=byId.get(x.id),k=roster(t);if((counts.get(k)||0)>=2)continue;counts.set(k,(counts.get(k)||0)+1);retained.push(t);if(retained.length===n)break;}
 // If all stat-only candidates share one roster, fill the remaining slots with distinct builds.
 if(retained.length<n)for(const x of rank){const t=byId.get(x.id);if(!retained.includes(t))retained.push(t);if(retained.length===n)break;}
 return retained;
}
let pool=[...all],initial=evaluate(pool,sample('initial',directed?10:18),'initial'),pop=elite(initial.rank,pool,10);save('initial',{rank:initial.rank,elites:pop});
for(const phase of ['roster','sets','stats']){
 for(let g=0;g<2;g++){
  const label=phase+'-'+g,offspring=children(pop,phase,18,label),trial=[...pop,...offspring];
  const result=evaluate(trial,sample(label,directed?12:24),label);
  pop=elite(result.rank,trial,10);
  save(label,{rank:result.rank,elites:pop,children:offspring});
  console.log(JSON.stringify({phase,generation:g+1,total,leader:result.rank[0]}));
 }
}
const finalists=pop.slice(0,4);
const calibration=evaluate([...finalists,control].filter((t,i,a)=>a.findIndex(x=>x.id===t.id)===i),sample('calibration',directed?28:35),'calibration');
const policies={};
if(directed)for(const t of [...finalists,control]){
 const rs=calibration.rows.filter(x=>x.candidate===t.id);
 policies[t.id]={};
 for(const groupName of ['reset-or-stall','other']){
  const sub=rs.filter(x=>x.profile===groupName),sampleRows=sub.length?sub:rs;
  const rank=modes.map(mode=>{const m=sampleRows.filter(x=>x.mode===mode);return {mode,rate:m.reduce((s,x)=>s+x.result,0)/m.length};}).sort((a,b)=>b.rate-a.rate||a.mode.localeCompare(b.mode));
  policies[t.id][groupName]=rank[0].mode;
 }
}
const choose=(t,f)=>directed?[policies[t.id][profile(f)]]:['open'];
const dev=evaluate([...finalists,control].filter((t,i,a)=>a.findIndex(x=>x.id===t.id)===i),train,'full-development',choose);
const selected=finalists.find(t=>t.id===dev.rank.find(x=>finalists.some(t=>t.id===x.id)).id);
assert(selected);
const compare=[selected,control].filter((t,i,a)=>a.findIndex(x=>x.id===t.id)===i);
const final=evaluate(compare,hold,'reserved-new-events',choose);
const named=evaluate(compare,[wolfe],'named-wolfe-regression',choose,12);
save('summary',{status:'provisional',experiment:directed?'CE':'Discovery',total,selected,controlHash:identity(control),development:dev.rank,final:final.rank,named:named.rank,policies,qualityRejects,dependencyFlags,source:{train:train.length,reserved:hold.length,trainEvents:[...new Set(train.map(t=>t.event))],reservedEvents:[...new Set(hold.map(t=>t.event))]},limitations:['New-event split reserved within this campaign, not globally blind; previous Sunday workflows may use these events.','Heuristic simulated play, modeled stat points where unpublished.','CE mode choices calibrated on development only; bring rates diagnostic, not a forced quota.','Finalist requires external PokéSynergy and prospective validation.']});
fs.writeFileSync(out+'selected.txt',exportTeam(selected.sets));
console.log(JSON.stringify({total,selected,development:dev.rank,final:final.rank,named:named.rank,policies,qualityRejects,dependencyFlags}));
