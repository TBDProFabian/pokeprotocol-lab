import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {runBattles} from '../src/engine/runner.ts';
const [directory,output]=process.argv.slice(2);
const read=file=>JSON.parse(fs.readFileSync(directory+'/'+file,'utf8'));
const teams=read('reina-five.json'), field=read('directed-commander/field.json');
assert.deepEqual(field.engine,PINS);
assert(process.env.POKEPROTOCOL_BATTLE_EVIDENCE==='1');
const panel=field.splits.development;
const matchups=[], jobs=[];
for(const [name,sets] of Object.entries(teams))for(const opponent of panel)for(let i=0;i<2;i++)for(const side of ['p1','p2']){
 const seed='011-reina:'+opponent.id+':'+i;
 const moves=opponent.sets.flatMap(s=>s.moves);
 matchups.push({name,opponent:opponent.id,side,seed,ground:moves.some(m=>['Earthquake','Earth Power','High Horsepower','Stomping Tantrum'].includes(m)),
  haze:moves.includes('Haze'),fairy:moves.some(m=>['Moonblast','Dazzling Gleam','Play Rough'].includes(m)),
  rillaboom:opponent.sets.some(s=>s.species==='Rillaboom'),heatran:opponent.sets.some(s=>s.species==='Heatran')});
 jobs.push({id:jobs.length,p1:side==='p1'?sets:opponent.sets,p2:side==='p2'?sets:opponent.sets,
  seed,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},keepLog:true});
}
const results=await runBattles(jobs,{workers:2});
assert.equal(results.length,jobs.length);
const rows=results.map((r,i)=>{
 const row=matchups[i], player=r[row.side];
 assert(r.id===i&&r.evidence?.selectionVerified&&['win','tie'].includes(r.evidence.termination)&&
  r.evidence.events.every(event=>event.accepted&&event.kind!=='fallback')&&r.p1.stats.invalid+r.p2.stats.invalid===0);
 return {...row,points:r.endedBy==='tie'?.5:Number(r.winner===row.side),leads:player.leads,brought:player.brought,
  switches:player.stats.switches,mega:player.stats.megaTurn,
  commander:r.log.some(l=>l.startsWith('|-activate|'+row.side)&&l.includes('Commander')),
  actions:r.log.filter(l=>/^\|(?:turn|move|switch|drag|-mega)\|/.test(l))};
});
const benchmarks=[];
for(const [name,sets] of Object.entries(teams))for(const opponent of panel){
 const battle=new PS.Battle({formatid:FORMAT_ID,seed:[1,2,3,4]});
 battle.setPlayer('p1',{name:'candidate',team:sets});battle.setPlayer('p2',{name:'opponent',team:opponent.sets});
 for(const defender of battle.p1.pokemon.filter(p=>['Dondozo','Regidrago','Corviknight','Rillaboom'].includes(p.species.name))){
  defender.item='';
  for(const attacker of battle.p2.pokemon.filter(p=>['Rillaboom','Heatran'].includes(p.species.name)))for(const id of attacker.moves){
   const move=battle.dex.getActiveMove(id);
   if(!['Wood Hammer','Heat Wave','Earth Power','High Horsepower','Grassy Glide','Flash Cannon'].includes(move.name))continue;
   move.willCrit=false;
   const rolls=Array.from({length:16},(_,i)=>{
    battle.randomizer=n=>Math.floor(n*(100-i)/100);
    const value=battle.actions.getDamage(attacker,defender,move,true);
    return typeof value==='number'?value:0;
   });
   benchmarks.push({name,opponent:opponent.id,move:move.name,attacker:attacker.species.name,
    defender:defender.species.name,hp:defender.maxhp,speed:defender.storedStats.spe,attackerSpeed:attacker.storedStats.spe,
    min:Math.min(...rolls),max:Math.max(...rolls),kos:rolls.filter(n=>n>=defender.maxhp).length});
  }
 }
}
fs.writeFileSync(output,JSON.stringify({confirmation:false,rows,benchmarks}),{flag:'wx'});
