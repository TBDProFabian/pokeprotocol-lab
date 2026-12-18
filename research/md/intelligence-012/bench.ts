import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
const [output]=process.argv.slice(2);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const rows=[];
for(const track of ['directed-commander','discovery-competitive','discovery-exploration']){
 const dir=path.join(output,track);
 const {inputs:{blobs}}=read(path.join(dir,'manifest.json'));
 const roster=read(path.join(dir,'inputs',blobs.roster+'.json'));
 const panel=read(path.join(dir,'inputs',blobs.panel+'.json'));
 for(const [name,sets] of Object.entries(roster))for(const foe of panel){
  const battle=new PS.Battle({formatid:FORMAT_ID,seed:[1,2,3,4]});
  battle.setPlayer('p1',{name:'candidate',team:sets});
  battle.setPlayer('p2',{name:'opponent',team:foe.sets});
  for(const member of battle.p1.pokemon.filter(p=>['Charizard','Archaludon','Heatran','Primarina','Corviknight','Farigiraf'].includes(p.species.name))){
   const relevant=battle.p2.pokemon.filter(p=>['Rillaboom','Heatran','Primarina','Garchomp','Milotic'].includes(p.species.name));
   for(const target of relevant)for(const id of member.moves){
    const move=battle.dex.getActiveMove(id);
    if(!['Solar Beam','Dragon Claw','Dragon Pulse','Heat Wave','Iron Head','Psychic Noise','Hyper Voice'].includes(move.name))continue;
    move.willCrit=false;
    const item=member.item;
    // Isolate base-species damage; active effects, items and field are intentionally omitted.
    member.item='';target.item='';
    const values=Array.from({length:16},(_,i)=>{
     battle.randomizer=n=>Math.floor(n*(100-i)/100);
     const result=battle.actions.getDamage(member,target,move,true);
     return typeof result==='number'?result:0;
    });
    member.item=item;
    rows.push({track,name,opponent:foe.id,species:member.species.name,target:target.species.name,
     move:move.name,baseSpeed:member.storedStats.spe,targetSpeed:target.storedStats.spe,
     scarfSpeed:item==='choicescarf'?Math.floor(member.storedStats.spe*1.5):null,
     min:Math.min(...values),max:Math.max(...values),hp:target.maxhp});
   }
  }
 }
}
assert(rows.length);
fs.writeFileSync(path.join(output,'native-benchmarks.json'),JSON.stringify({scope:'raw, base-form and isolated; no active field or item modifiers in damage',rows}));
