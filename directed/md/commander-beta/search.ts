import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';

import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {PS} from '../src/engine/vendor.ts';
import {exportTeam,validateTeam,normalizeSet} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/commander-beta';
fs.mkdirSync(out,{recursive:true});
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const save=(n,x)=>fs.writeFileSync(out+'/'+n+'.json',JSON.stringify(x,null,2)+'\n');
const cert=read('../reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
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
const regression=seeds.filter(t=>t.holdout).map(t=>team(t.id,t.sets));
// Invented matchup compositions informed by observed ranks, not reported actual teams.
const snow=seed('balance');snow[0]=fros;snow[3]=ninetales;
const electric=seed('dragon-artillery');electric[5]={...structuredClone(raichu),item:'Magnet'};
const fairy=seed('fairy');fairy[0]=floette;
const haze=seed('balance');haze[5]=milotic;
training.push(team('dragon-lightning-rod',electric),team('floette-fairy',fairy));

const whi=build('Whimsicott','Focus Sash','Prankster','Timid',{hp:32,spa:2,spe:32},['Tailwind','Moonblast','Taunt','Encore']);
const whiHerb={...structuredClone(whi),item:'Mental Herb'};
const star=build('Staraptor','Staraptite','Intimidate','Jolly',{hp:2,atk:32,spe:32},['Close Combat','Brave Bird','Double-Edge','Protect']);
const regi=build('Regigigas','Silk Scarf','Slow Start','Adamant',{hp:32,atk:32,spd:2},['Double-Edge','Drain Punch','High Horsepower','Protect']);
const gra=build('Grafaiai','Focus Sash','Prankster','Jolly',{hp:32,atk:2,spe:32},['Doodle','Knock Off','Taunt','Protect']);
const starBalance=seed('balance');starBalance[0]=star;
const starGround=seed('commander');starGround[0]=star;starGround[1]=structuredClone(raichu);
const regiField=seed('toxic');regiField[0]=regi;regiField[2]=gra;regiField[1]=structuredClone(whiHerb);

const opposingDondozo=build('Dondozo','Leftovers','Unaware','Careful',{hp:32,atk:2,spd:32},['Order Up','Body Press','Wave Crash','Protect']);
const opposingDroopy=build('Tatsugiri-Droopy','Tatsugirinite','Commander','Timid',{hp:2,spa:32,spe:32},['Draco Meteor','Muddy Water','Icy Wind','Protect']);
const knownMirror=seed('commander');
knownMirror[0]=opposingDondozo;
knownMirror[1]=opposingDroopy;
const stress=[
 team('staraptor-sneasler',starBalance), team('staraptor-ground',starGround),
 team('regigigas-doodle',regiField), team('droopy-mirror',knownMirror),
 team('freeze-dry-haze',snow), team('competitive-haze',haze),
];
// Authored before screening. Only candidate generation and the training/stress fields enter selection.
const from=(id,i)=>seed(id)[i];
const previousHoldout=[
 team('holdout-rain-staraptor',[star,from('rain',0),from('rain',1),from('rain',2),from('room',1),from('dragon-artillery',2)]),
 team('holdout-snow-eleki',[ninetales,fros,from('dragon-artillery',0),from('vest',5),from('fairy',3),from('fairy',5)]),
 team('holdout-regigigas-sun',[regi,gra,from('sun',0),from('sun',1),from('balance',4),from('vest',4)]),
 team('holdout-dondozo-fairy',[opposingDondozo,opposingDroopy,from('room',2),from('room',1),from('fairy',1),from('fairy',4)]),
 team('holdout-room-pressure',[from('room',0),from('room',3),from('room',1),from('dragon-artillery',4),from('balance',2),from('fairy',3)]),
];
const locked=[
 team('locked2-staraptor-snow',[star,ninetales,from('rain',1),from('dragon-artillery',4),from('room',1),from('balance',1)]),
 team('locked2-regi-rain',[regi,gra,from('rain',3),from('rain',2),from('dragon-artillery',2),from('balance',2)]),
 team('locked2-room-floette',[floette,from('room',0),from('room',1),from('room',3),from('vest',4),from('dragon-artillery',4)]),
 team('locked2-commander-sun',[opposingDondozo,opposingDroopy,from('sun',0),from('sun',2),from('fairy',1),from('balance',4)]),
 team('locked2-sash-dragon',[from('dragon-artillery',0),from('sun',2),from('vest',0),from('balance',3),from('balance',2),from('rain',5)]),
];
const dex=loadDex();
const inventory=read('../reports/md/discovery-inventory.json');
assert(!inventory.missing.length);
const r=rng(hash32('commander-beta-cold-start-1'));
const draw=a=>a[Math.floor(r()*a.length)];
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const species=s=>sd.species.get(s.species).baseSpecies;
const core=s=>['Dondozo','Tatsugiri'].includes(species(s));
const sig=t=>JSON.stringify(t.sets.map(s=>[s.species,s.ability,s.item,s.nature,s.evs,[...s.moves].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
const restricted=s=>['assaultvest','choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id);
function tradesUsedOffenseForUnused(set){
 const nature=sd.natures.get(set.nature);
 if(nature.name!=='Modest'&&nature.name!=='Adamant')return false;
 const boostedCategory=nature.name==='Modest'?'Special':'Physical';
 const ordinaryAttacks=set.moves.map(move=>sd.moves.get(move)).filter(move=>
  move.category!=='Status'&&move.basePower>0&&!move.overrideOffensiveStat&&
  !move.overrideOffensivePokemon&&!['bodypress','foulplay','shellsidearm'].includes(move.id));
 return ordinaryAttacks.length>0&&ordinaryAttacks.every(move=>move.category!==boostedCategory);
}
function legal(sets){
 if(sets.length!==6||species(sets[0])!=='Dondozo'||species(sets[1])!=='Tatsugiri')return false;
 if(new Set(sets.map(species)).size!==6||new Set(sets.filter(s=>s.item).map(s=>s.item)).size!==sets.filter(s=>s.item).length)return false;
 if(sets.some(s=>s.moves.length!==4||new Set(s.moves).size!==4||Object.values(s.evs).reduce((a,b)=>a+b,0)!==66||Object.values(s.evs).some(v=>v<0||v>32)||restricted(s)&&s.moves.some(m=>sd.moves.get(m).category==='Status')))return false;
 return !sets.some(tradesUsedOffenseForUnused)&&validateTeam(sets).ok;
}
const full=inventory.sets.filter(x=>x.set.moves.length===4&&Object.values(x.set.evs).reduce((a,b)=>a+b,0)===66&&(!restricted(x.set)||x.set.moves.every(m=>sd.moves.get(m).category!=='Status')));
const partners=full.filter(x=>!core(x.set));
const groups=new Map();for(const x of partners){if(!groups.has(x.id))groups.set(x.id,[]);groups.get(x.id).push(x.set);}
const allItems=dex.data.items.filter(i=>!i.megaStone).map(i=>i.name);
const natures=['Adamant','Modest','Jolly','Timid','Bold','Calm','Impish','Careful','Brave','Quiet','Relaxed','Sassy'];

const pairs=[];
for (const d of full.filter(x=>species(x.set)==='Dondozo')) {
 for (const t of full.filter(x=>species(x.set)==='Tatsugiri')) {
  const dondozo=structuredClone(d.set);
  const tatsugiri=structuredClone(t.set);
  if(dondozo.item&&dondozo.item===tatsugiri.item){
   const alternatives=['Leftovers','Sitrus Berry','Rocky Helmet','Mystic Water'];
   const fallback=alternatives.find(item=>item!==tatsugiri.item&&dex.getItem(item));
   assert(fallback,'no legal alternate item for overlapping core items');
   dondozo.item=fallback;
  }
  pairs.push({id:[d.ability,t.set.species,t.ability,t.target?'stone':'ordinary'].join('|'),sets:[dondozo,tatsugiri]});
 }
}
assert.equal(pairs.length,36,'Incomplete Dondozo × Tatsugiri ability, form and Mega inventory');
assert.equal(new Set(pairs.map(p=>p.id)).size,pairs.length);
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

for (const [i,pair] of pairs.entries()) {
 for (let context=0;context<2;context++) {
  let ok=false;
  for(let attempt=0;attempt<30&&!ok;attempt++){
   const sets=assemble(pair,null);
   if(sets)ok=add('core-'+i+'-'+context,sets,{pair:pair.id});
  }
  assert(ok,'missing core context '+pair.id);
 }
}
const routeCoverage=[];
for (const [id,group] of groups) {
 let ok=false;
 for (let offset=0;offset<pairs.length&&!ok;offset++) {
  const pair=pairs[(routeCoverage.length+offset)%pairs.length];
  const sets=assemble(pair,draw(group));
  if(sets)ok=add('route-'+routeCoverage.length,sets,{anchor:id,pair:pair.id});
 }
 assert(ok,'missing partner route '+id);
 routeCoverage.push(id);
}

const enduranceDondozo=build('Dondozo','Leftovers','Unaware','Careful',{hp:32,atk:18,spd:16},['Wave Crash','Order Up','Ice Fang','Protect']);
const pressDondozo=build('Dondozo','Sitrus Berry','Unaware','Impish',{hp:32,def:24,spd:10},['Wave Crash','Order Up','Body Press','Protect']);
const endureTatsugiri=build('Tatsugiri-Droopy','Tatsugirinite','Commander','Timid',{hp:10,spa:24,spe:32},['Muddy Water','Draco Meteor','Icy Wind','Protect']);
const scarfTatsugiri=build('Tatsugiri-Droopy','Choice Scarf','Commander','Timid',{hp:2,spa:32,spe:32},['Muddy Water','Draco Meteor','Icy Wind','Dragon Pulse']);
const drainTatsugiri=build('Tatsugiri-Droopy','Focus Sash','Storm Drain','Timid',{hp:2,spa:32,spe:32},['Muddy Water','Draco Meteor','Icy Wind','Protect']);
const latias=build('Latias','Mental Herb','Levitate','Timid',{hp:32,spa:12,spe:22},['Mist Ball','Tailwind','Heal Pulse','Recover']);
const gliscor=build('Gliscor','Toxic Orb','Poison Heal','Careful',{hp:32,atk:19,spd:15},['Toxic','Knock Off','High Horsepower','Protect']);
const sinistcha=build('Sinistcha','Rocky Helmet','Hospitality','Bold',{hp:32,def:24,spd:10},['Matcha Gotcha','Rage Powder','Life Dew','Protect']);
const gholdengo=build('Gholdengo','Life Orb','Good as Gold','Timid',{hp:2,spa:32,spe:32},['Make It Rain','Shadow Ball','Nasty Plot','Protect']);
const incineroar=build('Incineroar','Shuca Berry','Intimidate','Adamant',{hp:31,atk:15,def:10,spd:10},['Fake Out','Flare Blitz','Taunt','Parting Shot']);
const trialPartners=[
 [latias,incineroar,gholdengo,from('balance',2)],
 [gliscor,incineroar,gholdengo,from('balance',2)],
 [sinistcha,incineroar,gholdengo,from('rain',2)],
 [latias,sinistcha,from('dragon-artillery',2),from('vest',1)],
 [gliscor,from('balance',1),from('rain',2),from('vest',1)],
 [latias,from('balance',1),from('room',4),from('vest',5)],
 [gliscor,gholdengo,from('fairy',2),from('balance',2)],
 [sinistcha,from('rain',2),from('rain',0),from('vest',1)],
 [star,incineroar,latias,from('balance',2)],
 [from('balance',0),incineroar,gholdengo,from('balance',2)],
];
const starterRejections=[];
for(const [d,dondozo] of [enduranceDondozo,pressDondozo].entries()){
 for(const [t,tatsu] of [endureTatsugiri,scarfTatsugiri,drainTatsugiri].entries()){
  for(const [p,support] of trialPartners.entries()){
   const sets=structuredClone([dondozo,tatsu,...support]);
   if(!add('role-seed-'+d+'-'+t+'-'+p,sets,{source:'role-designed'}))starterRejections.push({
    id:[d,t,p],items:sets.map(set=>set.item),validation:validateTeam(sets).problems});
  }
 }
}
const roleSeedCount=candidates.filter(t=>t.source==='role-designed').length;
save('role-seeds',{accepted:roleSeedCount,rejected:starterRejections});
assert(roleSeedCount>=12,'too few legal role-designed starting teams');

const roster=t=>new Set(t.sets.map(species));
for(const t of [...training,...regression,...stress,...previousHoldout,...locked]){
 check(t);
 const restrictedStatus=t.sets.filter(restricted).some(s=>s.moves.some(m=>sd.moves.get(m).category==='Status'));
 assert(!restrictedStatus,'restrictive item with status move: '+t.id);
}
for(const t of locked) for(const o of [...training,...regression,...stress,...previousHoldout,...locked.filter(x=>x!==t)]){
 assert([...roster(t)].filter(s=>roster(o).has(s)).length<=4,'holdout overlap '+t.id+' / '+o.id);
}
save('field',{training,stress,regression,previousHoldout,locked,scope:'Synthetic; locked full rosters are excluded from scoring and mutation.'});
save('inventory',{pairs:pairs.map(p=>p.id),routeCoverage,initialCandidates:candidates.length});
save('screen-candidates',candidates);

function defense(teams,label){
 const teamPath=out+'/'+label+'-audit-teams.json',fieldPath=out+'/audit-field.json',resultPath=out+'/'+label+'-defense.json';
 fs.writeFileSync(teamPath,JSON.stringify(teams));
 fs.writeFileSync(fieldPath,JSON.stringify({teams:[...training,...stress]}));
 execFileSync('python',['../research/shared/coverage_audit.py','--dex','../data/md/dex.json','--teams',teamPath,'--field',fieldPath,'--output',resultPath],{stdio:'ignore'});
 const report=read(resultPath);
 assert.deepEqual(report.missingPriority,[]);
 const teamsById=new Map(teams.map(t=>[t.id,t]));
 return new Map(report.teams.map(t=>{
  const costs=t.modes.map(m=>{
   const risk=r=>Math.max(0,r.weak-r.resist-r.immune*2)+r.severe*.5;
   const moveKeys=['Earth Power','Earthquake','High Horsepower','Stomping Tantrum','Freeze-Dry','Close Combat','Brave Bird'];
   const moves=moveKeys.reduce((sum,key)=>sum+(m.flaggedMoves[key]?risk(m.flaggedMoves[key]):0),0);
   const noCore=m.selections.find(s=>s.slots.join(',')==='2,3,4,5');
   const ordinaryRisk=Object.values(noCore?.risks??{}).reduce((sum,v)=>sum+risk(v),0);
   const specificRisk=['Freeze-Dry','Flying Press'].reduce((sum,name)=>{
    const entry=noCore?.moveRisks?.[name];
    return sum+(entry?risk(entry):0);
   },0);
   const noCoreRisk=ordinaryRisk+specificRisk;
   return .08*Math.min(1,(moves+noCoreRisk)/14);
  });
  const sets=teamsById.get(t.id).sets;
  const punish=sets.some(un=>{
   return un.moves.some(name=>{
    const move=dex.getMove(name);
    return move&&move.category!=='Status'&&dex.data.typeChart[move.type]?.Fighting>1;
   });
  });
  return [t.id,Math.max(...costs)+(punish?0:.012)];
 }));
}
let total=0;
const leadPairs=[[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]];
function previewOrders(four){
 return leadPairs.map(([a,b])=>[four[a],four[b],...four.filter((_,i)=>i!==a&&i!==b)]);
}
function scheduledFour(mode,opponentIndex){
 if(mode==='partners')return [2,3,4,5];
 const pair=leadPairs[opponentIndex%leadPairs.length];
 return [0,1,2+pair[0],2+pair[1]];
}
function modeChoice(mode,opponentIndex,seedIndex){
 const orders=previewOrders(scheduledFour(mode,opponentIndex));
 return orders[(opponentIndex+seedIndex)%orders.length];
}
function canonicalSlots(slots){
 return [...slots].sort((a,b)=>a-b).join(',');
}
function addOutcome(groups,key,winner,side){
 const row=groups[key]??={games:0,wins:0,ties:0};
 row.games++;
 row.wins+=Number(winner===side);
 row.ties+=Number(!winner);
}
function direct(job,keepLog){
 const a=makePlayer(job.p1Player,dex,hash32(job.seed+'|p1'),undefined);
 const b=makePlayer(job.p2Player,dex,hash32(job.seed+'|p2'),undefined);
 if(job.order){
  const choice='team '+job.order.map(slot=>slot+1).join('');
  (job.swap?b.player:a.player).preview=()=>choice;
 }
 return playBattle({p1:job.p1,p2:job.p2,players:[a.player,b.player],seed:job.seed,assume:[a.assume,b.assume],maxTurns:180,keepLog});
}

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

async function evaluate(teams,field,n,label,mode='open',coreBonus=0,seedLabel=label){
 const jobs=[],pairs=[];
 for(const a of teams)for(const [opponentIndex,b] of field.entries()){
  const start=jobs.length;
  const adaptive=mode.startsWith('adaptive');
  const preferred=adaptive?selectPreview(a,b,coreBonus,mode):null;
  for(let i=0;i<n;i++){
   const swap=i%2===1;
   const seedIndex=Math.floor(i/2);
   const order=mode==='open'?null:preferred?.order||modeChoice(mode,opponentIndex,seedIndex);
   jobs.push({id:jobs.length,swap,order,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,
    p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},
    seed:'commander-beta-followup|'+seedLabel+'|'+b.id+'|'+Math.floor(i/2)});
  }
  pairs.push({a:a.id,b:b.id,start,plannedMega:preferred?.megaSlot??null});
 }
 const results=mode==='open'?await runBattles(jobs,{workers:2,onProgress:(done,count)=>{
  if(done===count||done%512===0)console.log(label,done,count);
 }}):jobs.map((job,i)=>{
  const sample=i%n<2&&n>=8;
  const x=direct(job,sample);
  if(sample)save(label+'-sample-'+i,x);
  return x;
 });
 assert.equal(results.length,jobs.length);
 const problems=[];
 const rows=pairs.map(pair=>{
  let wins=0,ties=0,core=0,mega=0;
  const brought=Array(6).fill(0),leads=Array(6).fill(0),leadPairs={},bringFours={},paired=[];
  for(let i=0;i<n;i++){
   const k=pair.start+i,job=jobs[k],side=job.swap?'p2':'p1';
   let x=results[k];
   assert(x,'missing simulated battle '+k);
   if(mode==='open'&&x.endedBy==='turncap')x=direct(job,true);
   const player=x[side],coreBrought=player.brought.includes(0)&&player.brought.includes(1);
   if(x.endedBy==='turncap'||x.p1.stats.invalid+x.p2.stats.invalid||
      ((mode==='partners'||mode==='adaptive-partners')&&player.brought.some(s=>s<2))||
      (mode==='core'&&!coreBrought)||
      (job.order&&(canonicalSlots(player.leads)!==canonicalSlots(job.order.slice(0,2))||
       canonicalSlots(player.brought)!==canonicalSlots(job.order))))problems.push({job:job.id,seed:job.seed,result:x});
   addOutcome(leadPairs,canonicalSlots(player.leads),x.winner,side);
   addOutcome(bringFours,canonicalSlots(player.brought),x.winner,side);
   if(seedLabel==='paired-locked')paired.push({seed:job.seed,side,result:x.winner===side?1:x.winner?0:.5});
   wins+=Number(x.winner===side);ties+=Number(!x.winner);core+=Number(coreBrought);
   mega+=Number(player.stats.megaTurn!==null);
   for(const s of player.brought)brought[s]++;
   for(const s of player.leads)leads[s]++;
  }
  return {id:pair.a,opponent:pair.b,wins,ties,n,core,mega,plannedMegaSlot:pair.plannedMega,brought,leads,leadPairs,bringFours,paired,rate:(wins+.5*ties)/n};
 });
 total+=jobs.length;
 save(label+'-rows',rows);
 if(problems.length)save(label+'-failures',problems);
 assert.equal(problems.length,0,label+' invalid choices, preview, or unresolved turn caps');
 return new Map(teams.map(t=>{
  const rates=rows.filter(row=>row.id===t.id).map(row=>row.rate);
  return [t.id,{mean:rates.reduce((a,b)=>a+b,0)/rates.length,worst:Math.min(...rates)}];
 }));
}
// Hold the bring-four fixed and share the same seed and side schedule across all six leads.
function compareLeads(teams,field){
 const report=[];
 const failures=[];
 for(const a of teams)for(const [index,opponent] of field.entries())for(const mode of ['core','partners']){
  const four=scheduledFour(mode,index);
  const results=previewOrders(four).map(order=>{
   const lead=canonicalSlots(order.slice(0,2));
   const outcomes=[];
   for(let i=0;i<8;i++){
    const swap=i%2===1;
    const job={swap,order,p1:swap?opponent.sets:a.sets,p2:swap?a.sets:opponent.sets,
     p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},
     seed:'commander-beta-preview-v2|'+opponent.id+'|'+Math.floor(i/2)};
    const x=direct(job,i<2),side=swap?'p2':'p1';
    const player=x[side];
    if(x.endedBy==='turncap'||x.p1.stats.invalid+x.p2.stats.invalid||
       canonicalSlots(player.leads)!==lead||canonicalSlots(player.brought)!==canonicalSlots(four)){
     failures.push({team:a.id,opponent:opponent.id,mode,lead,job,result:x});
    }
    outcomes.push({seed:job.seed,side,result:x.winner===side?1:x.winner?0:.5});
    if(i<2)save('lead-sample-'+a.id+'-'+opponent.id+'-'+mode+'-'+lead+'-'+i,x);
   }
   total+=outcomes.length;
   return {lead,outcomes,rate:outcomes.reduce((sum,x)=>sum+x.result,0)/outcomes.length};
  });
  report.push({team:a.id,opponent:opponent.id,mode,four,results});
 }
 save('paired-lead-comparison',{scope:'Exploratory eight games per lead; fixed four, four paired seeds, and heuristic opponents.',report});
 if(failures.length)save('paired-lead-failures',failures);
 assert.equal(failures.length,0,'invalid paired-lead matchup');
}
const priorities=stress;
function score(teams,normal,partner,penalties){
 return teams.map(({id,sets})=>{
  const open=normal.get(id),without=partner.get(id),exposure=penalties.get(id);
  return {id,route:sets[1].ability,open,without,exposure,
   score:.40*open.mean+.30*without.mean+.15*open.worst+.15*without.worst-exposure};
 }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
function retain(ranking,teams,limit){
 const chosen=new Set(),lineups=new Set();
 const lookup=new Map(teams.map(t=>[t.id,t]));
 function choose(row){
  const lineup=[...roster(lookup.get(row.id))].sort().join('|');
  if(!lineups.has(lineup)){chosen.add(row.id);lineups.add(lineup);}
 }
 for(const route of ['Commander','Storm Drain']){
  let accepted=0;
  for(const row of ranking.filter(r=>r.route===route)){
   const already=chosen.size;
   choose(row);
   accepted+=chosen.size-already;
   if(accepted>=Math.floor(limit/3))break;
  }
 }
 for(const row of ranking){if(chosen.size>=limit)break;choose(row);}
 return [...chosen].map(id=>lookup.get(id));
}
const screened=score(candidates,
 await evaluate(candidates,training,2,'screen-adaptive','adaptive',0),
 await evaluate(candidates,priorities,2,'screen-partners','partners'),
 defense(candidates,'screen'));
save('screen-ranking',screened);
let pop=retain(screened,candidates,18);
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

for(let generation=0;generation<3;generation++){
 const label='generation-'+generation;
 const trial=[...pop,...Array.from({length:18},(_,i)=>child(draw(pop),draw(pop),label+'-child-'+i))];
 const rank=score(trial,await evaluate(trial,training,8,label+'-adaptive','adaptive',0),
  await evaluate(trial,priorities,12,label+'-partners','partners'),defense(trial,label));
 pop=retain(rank,trial,12);
 save(label,{rank,elites:pop});
 console.log(JSON.stringify({generation,leader:rank[0].id,total}));
}
const ranking=score(pop,await evaluate(pop,[...training,...stress],16,'final-selection-adaptive','adaptive',0),
 await evaluate(pop,priorities,16,'final-selection-partners','partners'),defense(pop,'final-selection'));
const finalists=retain(ranking,pop,4);
const shortlistIds=finalists.map(t=>t.id);
save('shortlist',{status:'provisional',ranking,shortlistIds,finalists});
for(const t of finalists)fs.writeFileSync(out+'/'+t.id+'.txt',exportTeam(t.sets));
const profiles=[];
for(const [index,bonus] of [-.24,0,.24].entries()){
 const results=await evaluate(finalists,[...training,...stress],12,'calibration-'+index,'adaptive',bonus,'calibration');
 const mean=[...results.values()].reduce((sum,row)=>sum+row.mean,0)/finalists.length;
 profiles.push({bonus,mean});
}
profiles.sort((a,b)=>b.mean-a.mean||Math.abs(a.bonus)-Math.abs(b.bonus));
const frozen=profiles[0];
save('preview-calibration',{profiles,frozen,scope:'Development rosters only; the shortlist and preview coefficient are frozen before the holdout.'});
compareLeads(finalists,priorities);
// Fresh rosters are used once for the paired baseline comparison. The previous holdout is regression only.
await evaluate(finalists,locked,24,'locked-open','open',0,'paired-locked');
await evaluate(finalists,locked,24,'locked-adaptive','adaptive',frozen.bonus,'paired-locked');
const adaptive=read(out+'/locked-adaptive-rows.json');
const baseline=new Map(read(out+'/locked-open-rows.json').map(row=>[row.id+'|'+row.opponent,row]));
save('paired-preview-comparison',adaptive.map(row=>{
 const other=baseline.get(row.id+'|'+row.opponent);
 assert.equal(row.paired.length,other.paired.length);
 const deltas=row.paired.map((game,i)=>{
  const control=other.paired[i];
  assert.equal(game.seed,control.seed);
  assert.equal(game.side,control.side);
  return game.result-control.result;
 });
 return {id:row.id,opponent:row.opponent,baseline:other.rate,adaptive:row.rate,
  improved:deltas.filter(v=>v>0).length,worsened:deltas.filter(v=>v<0).length,unchanged:deltas.filter(v=>v===0).length};
}));
await evaluate(finalists,locked,24,'locked-partners','partners');
await evaluate(finalists,locked,24,'locked-adaptive-partners','adaptive-partners',frozen.bonus);
await evaluate(finalists,previousHoldout,12,'previous-holdout-regression','adaptive',frozen.bonus);
await evaluate(finalists,regression,12,'historical-opponents');
save('summary',{status:'provisional',format:FORMAT_ID,pins:PINS,total,shortlistIds,ranking,frozen,roleSeedCount,
 gates:{lockedSyntheticField:'completed',liveMDRoster:'pending',pokeSynergy:'pending'},
 limitations:['Synthetic, heuristic-agent benchmark only.','Both generated and role-designed starting candidates; bounded evolution.','The adaptive policy uses opposing species and base stats only at preview. The locked field is synthetic.']});
console.log(JSON.stringify({total,shortlistIds,status:'provisional'}));
