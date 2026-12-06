import fs from 'node:fs';
import assert from 'node:assert/strict';
import {assessSet,key} from './discovery_usage_gate.ts';
import {loadDex} from '../src/engine/load.ts';
import {normalizeSet,validateSet} from '../src/engine/sets.ts';

const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const dex=loadDex();
const root='../reports/discovery-usage';
const usage=read(root+'/usage.json');
const config=read('../data/md/discovery-mode.json').usageQuarantine;
assert(usage.regulation===config.regulation&&usage.format===config.format&&usage.threshold===config.belowPercent&&usage.comparison==='below');
const inventory=read('../reports/md/discovery-inventory.json');
const assess=set=>assessSet(set,usage,move=>dex.getMove(move));
const fingerprint=set=>JSON.stringify([set.species,set.item,set.nature,set.ability,[...set.moves].sort(),set.evs]);
const active=[],quarantine=[],seen=new Set();
function add(set,source){
 const id=fingerprint(set);
 if(seen.has(id))return;
 seen.add(id);
 const decision=assess(set);
 if(decision.status==='active')active.push({set,source});
 else quarantine.push({set,source,...decision});
}
for(const row of inventory.sets)if(row.set.moves.length===4)add(row.set,'inventory');
// Rebuild common options around verified moves, abilities and natures without diluting the cutoff.
for(const row of inventory.sets){
 const set=row.set,sid=key(set.species),profile=usage.sets[sid];
 if(usage.species[sid]!=='active'||profile?.ability?.[key(set.ability)]!=='active')continue;
 const choices=dex.getSpecies(set.species).learnset.map(move=>dex.getMove(move))
  .filter(move=>move&&profile.move?.[key(move.name)]==='active');
 const preferred=[...set.moves.map(move=>dex.getMove(move)).filter(move=>move&&profile.move?.[key(move.name)]==='active'),...choices];
 const allMoves=[...new Set(preferred.map(move=>move.name))];
 if(allMoves.length<4)continue;
 const natures=dex.data.natures.filter(nature=>profile.nature?.[key(nature.name)]==='active');
 for(const nature of natures){
  for(let i=0;i<Math.min(3,allMoves.length-3);i++){
   const moves=[...allMoves.slice(0,3),allMoves[3+i]];
   const proposed=normalizeSet({...set,nature:nature.name,moves});
   if(validateSet(proposed).ok)add(proposed,'recombined measured parts');
  }
 }
}
const counts={};
for(const decision of quarantine)counts[decision.status]=(counts[decision.status]??0)+1;
const species=new Set(active.map(row=>key(row.set.species)));
const output={threshold:usage.threshold,comparison:usage.comparison,marketSource:usage.speciesSource,setAttribution:usage.setAttribution,
 rawInventory:inventory.sets.length,eligibleSets:active.length,eligibleForms:species.size,quarantine:counts,
 notes:'Usage status is measured per form; set components use within-form denominators. Joint set frequency is unknown unless measured separately.'};
fs.writeFileSync(root+'/active.json',JSON.stringify({threshold:usage.threshold,active},null,2)+'\n');
fs.writeFileSync(root+'/quarantine.json',JSON.stringify({threshold:usage.threshold,quarantine},null,2)+'\n');
fs.writeFileSync(root+'/summary.json',JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output));
