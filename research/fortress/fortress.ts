// Offline single-variable comparison: no Arena import, upload, or promotion.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,validateTeam,exportTeam} from '../src/engine/sets.ts';
import {unitOf} from '../src/engine/policy/preview.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';

const dex=loadDex(), out='../reports/arena/fortress';
fs.mkdirSync(out,{recursive:true});
const source=fs.readFileSync('../arena/commander-20261217.txt','utf8');
const old='EVs: 32 HP / 25 SpD / 9 Spe\nJolly Nature';
const replacement='EVs: 2 HP / 32 Def / 32 SpD\nCareful Nature';
assert.equal(source.split(old).length,2,'Unexpected incumbent spread');
const candidate=source.replace(old,replacement);
const entries={incumbent:importTeam(source),fortress:importTeam(candidate)};
assert.equal(entries.incumbent.length,6);
assert.equal(entries.fortress.length,6);
assert.deepEqual(entries.incumbent.slice(1),entries.fortress.slice(1));
for(const [name,team] of Object.entries(entries)){
 assert(validateTeam(team).ok,name+' invalid');
 fs.writeFileSync(out+'/'+name+'.txt',exportTeam(team));
}
const records=[];
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
for(const [panel,file,expected] of [['screen','field.json',32],['check','check.json',48]]){
 const events=JSON.parse(fs.readFileSync('../research/dec17/'+file,'utf8'));
 const field=[];
 for(const e of events)for(const [idx,rows] of e.teams.entries()){
  if(panel==='screen'&&idx===0)continue;
  const id=e.url.split('/').pop()+'-'+(idx+1);
  const team=importTeam(rows.map(([mon,item,ability,nature,moves])=>
    mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n'));
  for(const mon of team)mon.evs=unitOf(dex,mon,true).set.evs;
  assert(team.length===6&&validateTeam(team).ok,id);
  const moves=team.flatMap(m=>m.moves.map(norm));
  field.push({id,team,reset:moves.some(m=>['haze','clearsmog'].includes(m)),rain:team.some(m=>norm(m.ability)==='drizzle')});
 }
 assert.equal(field.length,expected);
 for(const foe of field)for(const flip of [false,true])for(const [name,team] of Object.entries(entries)){
  const seed='md-fortress-'+foe.id+'-'+Number(flip);
  const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us'));
  const them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
  const [a,b]=flip?[them,us]:[us,them];
  const r=playBattle({seed,keepLog:true,p1:flip?foe.team:team,p2:flip?team:foe.team,players:[a.player,b.player],assume:[a.assume,b.assume]});
  const side=flip?'p2':'p1',own=r[side];
  let turn=0,activation=null;
  for(const line of r.log){
   if(line.startsWith('|turn|'))turn=Number(line.split('|')[2]);
   if(line.startsWith('|-activate|'+side)&&line.includes('ability: Commander')&&activation===null)activation=turn;
  }
  records.push({panel,name,foe:foe.id,seed,side,reset:foe.reset,rain:foe.rain,win:r.winner===side,decisive:!!r.winner,ended:r.endedBy,turns:r.turns,invalid:r.p1.stats.invalid+r.p2.stats.invalid,activation,brought:own.brought,lead:own.leads.map(i=>team[i].species)});
  fs.writeFileSync(out+'/games.json',JSON.stringify(records,null,2));
 }
}
function summarize(rows){
 const pairs=rows.filter(x=>x.name==='fortress').map(x=>[rows.find(y=>y.name==='incumbent'&&x.seed===y.seed),x]);
 assert(pairs.every(([a,b])=>a&&b));
 const valid=pairs.filter(([a,b])=>a.decisive&&b.decisive&&a.invalid===0&&b.invalid===0);
 return {scheduledPairs:pairs.length,validPairs:valid.length,excludedPairs:pairs.length-valid.length,incumbentWins:valid.filter(([a])=>a.win).length,fortressWins:valid.filter(([,b])=>b.win).length,gains:valid.filter(([a,b])=>!a.win&&b.win).length,losses:valid.filter(([a,b])=>a.win&&!b.win).length,
  activation:{incumbent:valid.filter(([a])=>a.activation!==null).length,fortress:valid.filter(([,b])=>b.activation!==null).length},
  invalidChoices:rows.reduce((n,x)=>n+x.invalid,0),nondecisive:rows.filter(x=>!x.decisive).length};
}
const summary={};
for(const panel of ['screen','check']){
 const rows=records.filter(x=>x.panel===panel);
 summary[panel]={all:summarize(rows),hazeOrClearSmog:summarize(rows.filter(x=>x.reset)),drizzle:summarize(rows.filter(x=>x.rain))};
}
fs.writeFileSync(out+'/summary.json',JSON.stringify(summary,null,2));
console.log('FORTRESS '+JSON.stringify(summary));
assert.equal(records.length,320);
assert(records.every(r=>r.invalid===0&&r.decisive),'Incomplete or invalid evidence; do not rank.');
