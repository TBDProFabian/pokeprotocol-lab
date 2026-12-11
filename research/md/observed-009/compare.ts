import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {importTeam,exportTeam,validateTeam} from '../src/engine/sets.ts';
import {runBattles} from '../src/engine/runner.ts';

const [fieldFile, repo, output, mode="baseline", campaigns] = process.argv.slice(2);
const bytes = fs.readFileSync(fieldFile);
const field = JSON.parse(bytes.toString());
assert(field.observed && field.engine && process.env.POKEPROTOCOL_BATTLE_EVIDENCE === '1');
assert.deepEqual(field.engine,PINS);
const read = file => importTeam(fs.readFileSync(repo + '/' + file, 'utf8'));
const raichu = read('audit/008/sash-raichu-y.txt');
const corviknight = importTeam(`Corviknight @ Occa Berry
Ability: Mirror Armor
Level: 50
EVs: 32 HP / 32 Def / 2 SpD
Careful Nature
- Brave Bird
- Iron Head
- Tailwind
- Roost`)[0];
let reina = {curly:read('research/md/paired-007/curly-control.txt'),raichu,
  corviknight:raichu.map(set=>set.species==='Sneasler'?corviknight:set)};
let kaede = {original:read('research/md/paired-007/discovery-control.txt'),
  combined:read('audit/008/discovery-combined.txt')};
if(mode==='corviknight') {
 const alter=fields=>reina.corviknight.map(set=>set.species==='Corviknight'?{...set,...fields}:set);
 reina={occa:reina.corviknight, helmet:alter({item:'Rocky Helmet'}),
  speed:alter({evs:{hp:32,atk:0,def:20,spa:0,spd:2,spe:12}}),
  special:alter({evs:{hp:32,atk:0,def:16,spa:0,spd:18,spe:0}})};
 kaede={};
}
if(mode==='frozen'){
 const load=(track,role)=>readAbsolute(campaigns+'/'+track+'-status.'+role+'.txt');
 const readAbsolute=file=>importTeam(fs.readFileSync(file,'utf8'));
 reina={incumbent:load('directed-commander','incumbent'),frozen:load('directed-commander','challenger')};
 kaede=Object.fromEntries(['discovery-competitive','discovery-exploration'].flatMap(track=>
  ['incumbent','challenger'].map(role=>[track+'-'+role,load(track,role)])));
}
for (const team of Object.values({...reina,...kaede})) {
 const verdict=validateTeam(team);
 assert(verdict.ok,verdict.problems.join('; '));
}
const dex=PS.Dex.forFormat(FORMAT_ID);
const roles = sets => [...new Set(sets.flatMap(set=>set.moves.map(move=>dex.moves.get(move))
 .filter(move=>move.type==='Ground' && move.category!=='Status')
 .map(move=>['allAdjacent','allAdjacentFoes'].includes(move.target)?'ground-spread':'ground-single')))];
const jobs=[], matches=[];
function add(track,name,team,opp,rep,side,split) {
 const seed='observed-009:'+split+':'+opp.id+':'+rep;
 matches.push({track,name,opponent:opp.id,event:opp.eventId,rep,side,split,roles:roles(opp.sets)});
 jobs.push({id:jobs.length,p1:side==='p1'?team:opp.sets,p2:side==='p2'?team:opp.sets,
   p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed,keepLog:true});
}
for (const split of mode==='corviknight'?['development']:mode==='frozen'?['holdout']:['development','holdout']) for (const opponent of field.splits[split]) {
 for(const [track,rosters] of Object.entries({reina,kaede})) for(const [name,team] of Object.entries(rosters))
  for(let rep=0;rep<2;rep++) for(const side of ['p1','p2']) add(track,name,team,opponent,rep,side,split);
}
const pool=field.splits.training;
if(mode==='baseline')for(const [index,team] of pool.entries()) for(const side of ['p1','p2'])
 add('field',team.id,team.sets,pool[(index+Math.ceil(pool.length/3))%pool.length],0,side,'training');
const results=await runBattles(jobs,{workers:2});
assert.equal(results.length,jobs.length);
const rows=results.map((battle,i)=>{
 assert.equal(battle.id,i);
 const row=matches[i], player=battle[row.side];
 const valid=battle.evidence?.selectionVerified===true && ['win','tie'].includes(battle.evidence.termination) &&
  battle.evidence.events.every(event=>event.accepted&&event.kind!=='fallback') &&
  battle.p1.stats.invalid+battle.p2.stats.invalid===0;
 return {...row,valid,points:!valid?null:battle.endedBy==='tie'?.5:Number(battle.winner===row.side),
  brought:player.brought,leads:player.leads,megaTurn:player.stats.megaTurn,
  commander:battle.log.some(l=>l.startsWith('|-activate|'+row.side)&&l.includes('Commander')),
  actions:battle.log.filter(l=>['Tailwind','Roost','Iron Head'].some(move=>l.startsWith('|move|'+row.side)&&l.includes('|'+move+'|')))};
});
const benchmarks=[];
if(mode==='corviknight')for(const [name,team] of Object.entries(reina)){
 for(const opponent of field.splits.development){
  const battle=new PS.Battle({formatid:FORMAT_ID,seed:[1,2,3,4]});
  battle.setPlayer('p1',{name:'candidate',team});
  battle.setPlayer('p2',{name:'opponent',team:opponent.sets});
  const bird=battle.p1.pokemon.find(p=>p.species.name==='Corviknight');
  const originalItem=bird.item;
  bird.item=''; // Isolate raw rolls from item consumption across benchmark draws.
  for(const foe of battle.p2.pokemon)for(const id of foe.moves){
   const move=battle.dex.getActiveMove(id);
   if(move.type!=='Fire'||!move.basePower||move.category==='Status'||move.onBasePower||move.basePowerCallback||move.multihit)continue;
   move.willCrit=false;
   const raw=Array.from({length:16},(_,i)=>{
    battle.randomizer=n=>Math.floor(n*(100-i)/100);
    const value=battle.actions.getDamage(foe,bird,move,true);
    assert(typeof value==='number');
    return value;
   });
   benchmarks.push({name,opponent:opponent.id,foe:foe.species.name,move:move.name,hp:bird.maxhp,
    speed:bird.storedStats.spe,foeSpeed:foe.storedStats.spe,raw,occAdjusted:originalItem==='occaberry'?raw.map(n=>Math.ceil(n/2)):raw});
  }
 }
}
fs.writeFileSync(output,JSON.stringify({fieldSha256:createHash('sha256').update(bytes).digest('hex'),
 mode,benchmarks,observed:true,inferredOpponentSpreads:field.containsInferredSpreads,games:rows.length,
 valid:rows.filter(row=>row.valid).length,imports:Object.fromEntries(Object.entries({...reina,...kaede}).map(([k,v])=>[k,exportTeam(v)])),rows},null,2)+'\n',{flag:'wx'});
