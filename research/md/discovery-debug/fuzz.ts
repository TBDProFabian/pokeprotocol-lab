import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {hash32,rng} from '../src/engine/stats.ts';
import {validateTeam,exportTeam,importTeam,statPointProblems} from '../src/engine/sets.ts';
import {playBattle} from '../src/engine/battle.ts';
import {analyzePreview,unitOf} from '../src/engine/policy/preview.ts';
import {makePlayer} from '../src/engine/players.ts';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';

const out='../reports/discovery-debug';
fs.mkdirSync(out,{recursive:true});
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const save=(name,data)=>fs.writeFileSync(out+'/'+name+'.json',JSON.stringify(data,null,2)+'\n');
const cert=read('../reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
const entries=read('../reports/md/discovery-inventory.json').sets;
const synthetic=read('../data/md/synthetic-seeds.json').teams;
const dex=loadDex(),sd=PS.Dex.forFormat(FORMAT_ID);
const baseSpecies=set=>sd.species.get(set.species).baseSpecies;
const id=name=>String(name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const item=set=>sd.items.get(set.item).id;
const baseForm=set=>sd.species.get(set.species).id;
const core=set=>['Dondozo','Tatsugiri'].includes(baseSpecies(set));
const sets=entries.filter(x=>x.set.moves.length===4).map(x=>x.set);
const dondozo=sets.filter(x=>baseSpecies(x)==='Dondozo');
const tatsugiri=sets.filter(x=>baseSpecies(x)==='Tatsugiri');
const stones=sets.filter(s=>!core(s)&&Boolean(sd.items.get(s.item).megaStone));
const other=sets.filter(s=>!core(s));
const ordinary=dex.data.items.filter(i=>!i.megaStone);
const stats=['hp','atk','def','spa','spd','spe'];
assert(dondozo.length>=3&&tatsugiri.length>=12&&stones.length>50);
function spread(random){
 const values=Object.fromEntries(stats.map(stat=>[stat,0]));
 for(let point=0;point<66;point++){
  const choices=stats.filter(stat=>values[stat]<32);
  values[choices[Math.floor(random()*choices.length)]]++;
 }
 return values;
}
function signature(team){
 return team.map(s=>[baseForm(s),id(s.ability),item(s),id(s.nature),s.level??50,
   s.gender??'',stats.map(stat=>s.evs[stat]??0),s.moves.map(id)]);
}
function sample(random,index,phase){
 const draw=rows=>rows[Math.floor(random()*rows.length)];
 const result=phase==='core'||phase==='secondary'?
  [structuredClone(dondozo[index%dondozo.length]),structuredClone(tatsugiri[index%tatsugiri.length])]:[];
 if(result.length&&item(result[0])&&item(result[0])===item(result[1]))result[0].item='Leftovers';
 if(phase==='secondary'){
  const options=tatsugiri.filter(set=>Boolean(sd.items.get(set.item).megaStone));
  result[1]=structuredClone(options[index%options.length]);
  result.push(structuredClone(draw(stones)));
 }
 const usedSpecies=new Set(result.map(baseSpecies));
 const usedItems=new Set(result.filter(s=>s.item).map(item));
 for(let attempt=0;attempt<400&&result.length<6;attempt++){
  const s=structuredClone(draw(other));
  if(usedSpecies.has(baseSpecies(s)))continue;
  if(index%4===0){
   const proposed=draw(ordinary);
   // Preserve status move access for Assault Vest; Choice items still allow locking into a status move.
   if(proposed.id!=='assaultvest'||s.moves.every(move=>sd.moves.get(move).category!=='Status'))s.item=proposed.name;
  }
  if(s.item&&usedItems.has(item(s)))continue;
  usedSpecies.add(baseSpecies(s));if(s.item)usedItems.add(item(s));result.push(s);
 }
 assert.equal(result.length,6);
 if(index%2===0)for(const set of result)set.evs=spread(random);
 const validation=validateTeam(result);
 assert(validation.ok,JSON.stringify({phase,index,problems:validation.problems,sets:result}));
 assert.deepEqual(signature(importTeam(exportTeam(result))),signature(result),'Showdown import/export changed battle fields');
 return result;
}
function simulate(ours,theirs,seed,swap,phase,index,keepLog){
 const configs=[{type:'heuristic'},{type:index%8===0?'random':'heuristic'}];
 const players=configs.map((config,i)=>makePlayer(config,dex,hash32(seed+'|'+i),undefined));
 const ourSide=swap?'p2':'p1';
 if(phase!=='open'){
  players[swap?1:0].player.preview=()=>phase==='secondary'&&index%2?'team 3456':'team 1234';
 }
 const result=playBattle({p1:swap?theirs:ours,p2:swap?ours:theirs,
  players:players.map(x=>x.player),assume:players.map(x=>x.assume),seed,maxTurns:180,keepLog});
 return {result,ourSide};
}
const legalPoints={hp:32,atk:32,def:2,spa:0,spd:0,spe:0};
assert.equal(statPointProblems(legalPoints).length,0);
assert.equal(statPointProblems({...legalPoints,def:1}).length,0,'unused points are allowed');
for(const bad of [-1,33,1.5,NaN,Infinity])assert(statPointProblems({...legalPoints,def:bad}).length,'accepted illegal stat point value '+bad);
assert(statPointProblems({...legalPoints,def:3}).length,'accepted total above the cap');
const batchSeeds=['debug-a','debug-b','debug-c','debug-d','debug-e','debug-f'];
const faults=[],unresolved=[],receipts=[];
for(const batch of batchSeeds){
 const random=rng(hash32(batch)),receipt={batch,generated:0,battles:0,confirmedViolations:0,unresolved:0,
  species:new Set(),abilities:new Set(),items:new Set(),moves:new Set(),megaRoutes:new Set(),observedMegas:0};
 for(let index=0;index<96;index++){
  const phase=['open','core','secondary'][index%3];
  const caseId=batch+'-'+index;
  let ours,theirs,lastBattle;
  try{
   // Visits all 12 Tatsugiri variants over the generated Commander and double-stone fixtures.
   ours=sample(random,Math.floor(index/3),phase);
   theirs=index%2?synthetic[index%synthetic.length].sets:sample(random,index,'open');
   receipt.generated++;
   if(phase==='secondary'){
    const eligible=ours.map((set,i)=>sd.items.get(set.item).megaStone?i:-1).filter(i=>i>=0);
    assert(eligible.length>=2,'secondary fixture needs two stone holders');
    for(const i of eligible){
     const base=unitOf(dex,ours[i],false), mega=unitOf(dex,ours[i],false,true);
     assert.equal(id(base.species),baseForm(ours[i]),'base preview leaked Mega form');
     assert.notEqual(id(mega.species),id(base.species));
    }
    if(index%8===2){
     const oppTeam=theirs.map(set=>({...set,evs:Object.fromEntries(stats.map(stat=>[stat,0]))}));
     const p=analyzePreview(dex,{myTeam:ours,oppTeam,side:'p1'},.4);
     assert.equal(new Set(p.chosen).size,4);
     assert(p.chosenMega===null||eligible.includes(p.chosenMega)&&p.chosen.includes(p.chosenMega));
     assert.equal(p.myStrategy.length,15);
     assert(Math.abs(p.myStrategy.reduce((sum,x)=>sum+x,0)-1)<1e-8);
    }
   }
   for(const set of [...ours,...theirs]){
    receipt.species.add(baseForm(set));receipt.abilities.add(set.ability);
    if(set.item)receipt.items.add(set.item);
    if(sd.items.get(set.item).megaStone)receipt.megaRoutes.add(baseForm(set)+'|'+item(set));
    for(const move of set.moves)receipt.moves.add(move);
   }
   for(const swap of [false,true]){
    const {result,ourSide}=simulate(ours,theirs,caseId,swap,phase,index,true);
    receipt.battles++;
    lastBattle={swap,result};
    if(result.endedBy==='turncap'){unresolved.push({caseId,phase,swap,ours,theirs,result});receipt.unresolved++;continue;}
    assert.equal(result.p1.stats.invalid+result.p2.stats.invalid,0,'invalid action chosen');
    const seen={p1:0,p2:0};
    for(const message of result.log??[]){
     const match=String(message).match(/\|-mega\|(p[12])/);
     if(match)seen[match[1]]++;
    }
    assert(seen.p1<=1&&seen.p2<=1,'more than one Mega Evolution by a side');
    receipt.observedMegas+=seen.p1+seen.p2;
    if(phase!=='open')assert.deepEqual(result[ourSide].brought,phase==='secondary'&&index%2?[2,3,4,5]:[0,1,2,3]);
    if(index%16===0){
     const repeat=simulate(ours,theirs,caseId,swap,phase,index,true).result;
     const battleLog=logs=>logs.filter(line=>!line.startsWith('|t:|'));
     assert.deepEqual([repeat.winner,repeat.turns,battleLog(repeat.log)],[result.winner,result.turns,battleLog(result.log)],'replay changed on identical inputs');
    }
   }
  }catch(error){
   faults.push({caseId,phase,ours,theirs,lastBattle,error:String(error.stack??error)});
   receipt.confirmedViolations++;
  }
 }
 receipts.push(Object.fromEntries(Object.entries(receipt).map(([key,value])=>[key,value instanceof Set?[...value].sort():value])));
 console.log(JSON.stringify({batch,generated:receipt.generated,battles:receipt.battles,
  violations:receipt.confirmedViolations,unresolved:receipt.unresolved,observedMegas:receipt.observedMegas}));
 save('receipts',receipts);
 save('counterexamples',faults);
 save('unresolved',unresolved);
}
assert(receipts.every(row=>row.observedMegas>0),'test matrix never observed a Mega Evolution');
assert.equal(faults.length,0,'Generated cases found reproducible failures; see counterexamples');
assert.equal(unresolved.length,0,'Battle cap left cases unresolved; inspect before declaring the sweep clean');
