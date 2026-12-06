import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {validateTeam} from '../src/engine/sets.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';

const out='../reports/commander-roles';
fs.mkdirSync(out,{recursive:true});
function read(path){return JSON.parse(fs.readFileSync(path,'utf8'));}
function save(name,data){fs.writeFileSync(out+'/'+name+'.json',JSON.stringify(data,null,2)+'\n');}
const cert=read('../reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT_ID);
const input='../commander-input/reports/commander-beta/';
const shortlist=read(input+'shortlist.json').finalists.filter(team=>team.sets[1].ability==='Commander');
const field=read(input+'field.json');
assert(shortlist.length>=2&&field.stress.length===6&&field.locked.length===5);
const dex=loadDex(),fixed=shortlist.find(team=>team.id==='generation-0-child-1');
assert(fixed&&fixed.sets[5].species==='Rillaboom'&&fixed.sets[5].nature==='Modest');
const adamant=structuredClone(fixed);
adamant.sets[5].nature='Adamant';
assert(validateTeam(adamant.sets).ok);
const cases=[...shortlist.map(team=>({key:team.id,team,nature:'archived'})),{key:fixed.id+'-adamant',team:adamant,nature:'Adamant'}];
function combinations(values,count){
 if(count===0)return [[]];
 return values.flatMap((value,index)=>combinations(values.slice(index+1),count-1).map(tail=>[value,...tail]));
}
const fours=combinations([0,1,2,3,4,5],4);
assert.equal(fours.length,15);
const slots=array=>[...array].sort((a,b)=>a-b).join(',');
const variants=[...field.stress.map(team=>({team,panel:'stress'})),...field.locked.map(team=>({team,panel:'previously-seen'}))];
const games=[],failures=[];
let reportCount=0;
function events(log,side){
 const moves={},healing={},boosts={};
 for(const line of log??[]){
  const [,event,actor,detail]=line.split('|');
  if(!actor?.startsWith(side))continue;
  if(event==='move'){
   const key=actor.slice(5)+'|'+detail;
   moves[key]=(moves[key]||0)+1;
  }else if(event==='-heal'){
   const reason=line.split('|').slice(4).join('|');
   const key=actor.slice(5)+'|'+reason;
   healing[key]=(healing[key]||0)+1;
  }else if(event==='-boost'){
   const key=actor.slice(5)+'|'+detail;
   boosts[key]=(boosts[key]||0)+1;
  }
 }
 return {moves,healing,boosts,commander:(log??[]).some(line=>line.startsWith('|-activate|'+side)&&line.includes('Commander'))};
}
function simulate(team,opponent,order,seed,side,capture){
 const configs=[{type:'heuristic'},{type:'heuristic'}];
 const agents=configs.map((c,i)=>makePlayer(c,dex,hash32(seed+'|p'+(i+1)),undefined));
 const swap=side==='p2';
 agents[swap?1:0].player.preview=()=> 'team '+order.map(i=>i+1).join('');
 return playBattle({p1:swap?opponent.sets:team.sets,p2:swap?team.sets:opponent.sets,
  players:agents.map(x=>x.player),assume:agents.map(x=>x.assume),seed,keepLog:capture,maxTurns:180});
}
for(const candidate of cases){
 for(const {team:opponent,panel} of variants){
  for(const four of fours){
   if(candidate.nature==='Adamant'&&!four.includes(5))continue;
   for(const lead of combinations(four,2)){
    const order=[...lead,...four.filter(i=>!lead.includes(i))];
    for(const repeat of [0,1])for(const side of ['p1','p2']){
     const seed='commander-roles-v1|'+opponent.id+'|'+slots(lead)+'|'+repeat;
     const capture=repeat===0&&side==='p1';
     const result=simulate(candidate.team,opponent,order,seed,side,capture);
     const player=result[side];
     if(result.endedBy==='turncap'||result.p1.stats.invalid+result.p2.stats.invalid||
      slots(player.brought)!==slots(four)||slots(player.leads)!==slots(lead)){
      const evidence=capture?result:simulate(candidate.team,opponent,order,seed,side,true);
      failures.push({candidate:candidate.key,opponent:opponent.id,order,seed,side,evidence});
      continue;
     }
     games.push({team:candidate.key,opponent:opponent.id,panel,four:slots(four),lead:slots(lead),repeat,side,
      win:result.winner===side?1:result.winner?0:.5,turns:result.turns,
      events:capture?events(result.log,side):undefined});
    }
   }
  }
  reportCount++;
  if(reportCount%4===0)console.log(JSON.stringify({batches:reportCount,games:games.length,failures:failures.length}));
 }
}
save('failures',failures);
save('games',games);
assert.equal(failures.length,0,'failed games invalidate paired conclusions');
const byKey=new Map(games.map(g=>[[g.team,g.opponent,g.four,g.lead,g.repeat,g.side].join('|'),g]));
function matched(a,b){
 const deltas=a.map((x,i)=>x.win-b[i].win);
 return {games:deltas.length,newWins:deltas.filter(x=>x>0).length,newLosses:deltas.filter(x=>x<0).length,
  mean:deltas.reduce((sum,x)=>sum+x,0)/deltas.length};
}
const nature=[];
for(const {team:opponent,panel} of variants){
 const rows=games.filter(x=>x.team===fixed.id+'-adamant'&&x.opponent===opponent.id);
 const controls=rows.map(g=>byKey.get([fixed.id,g.opponent,g.four,g.lead,g.repeat,g.side].join('|')));
 assert(controls.every(Boolean));
 nature.push({opponent:opponent.id,panel,adamant:rows.reduce((s,x)=>s+x.win,0),modest:controls.reduce((s,x)=>s+x.win,0),...matched(rows,controls)});
}
save('rillaboom-nature',nature);
const collections=new Map();
for(const g of games){
 const key=[g.team,g.opponent,g.four].join('|');
 if(!collections.has(key))collections.set(key,[]);
 collections.get(key).push(g);
}
const selections=[];
for(const rows of collections.values()){
 const {team,opponent,panel,four}=rows[0];
 const chosen=four.split(',').map(Number);
 const rate=rows.reduce((sum,g)=>sum+g.win,0)/rows.length;
 const core=chosen.includes(0)?chosen.includes(1)?'both':'dondozo-only':chosen.includes(1)?'tatsugiri-only':'partners';
 selections.push({team,opponent,panel,four,core,rate,games:rows.length});
}
save('bring-four-rates',selections);
const changes=[];
for(const team of shortlist)for(const {team:opponent,panel} of variants){
 for(const [left,right] of combinations(fours,2)){
  const common=left.filter(x=>right.includes(x));
  if(common.length!==3)continue;
  const leftKey=slots(left),rightKey=slots(right);
  const sharedLeads=new Set(combinations(common,2).map(slots));
  const a=collections.get([team.id,opponent.id,leftKey].join('|')).filter(g=>sharedLeads.has(g.lead));
  const b=a.map(g=>byKey.get([team.id,g.opponent,rightKey,g.lead,g.repeat,g.side].join('|')));
  assert.equal(a.length,12);assert(b.every(Boolean));
  changes.push({team:team.id,opponent:opponent.id,panel,from:leftKey,to:rightKey,
   removed:left.find(x=>!common.includes(x)),added:right.find(x=>!common.includes(x)),...matched(b,a)});
 }
}
save('matched-slot-changes',changes);
save('summary',{sourceRun:47572195128,teams:cases.map(c=>[c.key,c.team.sets.map(s=>s.species)]),
 opponents:variants.length,games:games.length,selections:selections.length,matchedSlotChanges:changes.length,
 nature,scope:'Heuristic simulator. Previously seen field; exploratory. Matched slots share three Pokémon, lead pair, seed and side. Effects remain matchup-specific.'});
console.log(JSON.stringify({games:games.length,matchedSlotChanges:changes.length,nature}));
