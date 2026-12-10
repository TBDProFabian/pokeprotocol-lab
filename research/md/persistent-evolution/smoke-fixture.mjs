// Creates synthetic integration inputs only. Production commands must use an explicit tournament snapshot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const [seedsFile,output]=process.argv.slice(2);
assert(seedsFile&&output,'Usage: node smoke-fixture.mjs SYNTHETIC_SEEDS OUTPUT_DIRECTORY');
const {observed,teams}=JSON.parse(fs.readFileSync(seedsFile,'utf8'));
assert(observed===false&&teams.length>=8,'Require synthetic fixture inputs');
fs.mkdirSync(output);
function write(name,value) {
  fs.writeFileSync(path.join(output,name),JSON.stringify(value,null,2)+'\n');
}
const events=[teams.slice(0,4),teams.slice(4,6),teams.slice(6,8)].map((group,i)=>({
  event:{id:'fixture-'+i,name:'Champions Regulation M-D synthetic fixture',date:'2026-12-0'+(3+2*i),players:40,finished:true},
  standings:group.map((row,j)=>({placing:17+j,decklist:row.sets.map(set=>({...set,statPoints:set.evs}))})),
}));
events[0].standings.push({...events[0].standings[0],placing:21});
write('snapshot.json',{source:'explicit synthetic fixture',asOf:'2026-12-09',events});
write('usage.json',{threshold:1,regulation:'M-D',format:'doubles',species:{},sets:{}});
const config={track:'discovery-exploration',generations:1,populationSize:2,repeats:1,
  limits:{training:32,development:8,holdout:8},initial:'training',pool:'training'};
write('config.json',config);
const commander=teams.find(team=>team.id==='commander').sets;
const variant=[...commander.slice(0,-1)].concat({...commander.at(-1),evs:{...commander.at(-1).evs}});
const raised=Object.keys(variant.at(-1).evs).find(k=>variant.at(-1).evs[k]>0);
const lowered=Object.keys(variant.at(-1).evs).find(k=>variant.at(-1).evs[k]===0);
variant.at(-1).evs[raised]--;
variant.at(-1).evs[lowered]++;
for(const track of ['directed-commander','directed-alternative']){
  const initial=[commander,variant].map(sets=>sets.map(s=>
    track==='directed-alternative'&&s.species==='Tatsugiri'?{...s,ability:'Storm Drain'}:s));
  write(track+'.json',{...config,track,initial});
}
