import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
import {assessSet,key} from './discovery_usage_gate.ts';
import {digest} from './core.mjs';

const [fieldFile, repo, root] = process.argv.slice(2);
const field=JSON.parse(fs.readFileSync(fieldFile,'utf8'));
assert(field.observed && field.format===FORMAT_ID);
const original=field.splits.training;
const counts: Record<string,number> = {}, profiles={};
let total=0;
function count(counts,name){counts[name]=(counts[name]??0)+1;}
for (const row of original) for (const _ of row.occurrences) {
 total++;
 for(const set of row.sets){
  const id=key(set.species);
  count(counts,id);
  const profile=profiles[id]??={nature:{},ability:{},move:{}};
  count(profile.nature,key(set.nature));
  count(profile.ability,key(set.ability));
  for(const move of new Set(set.moves.map(key)))count(profile.move,move);
 }
}
const grade=(values,denominator)=>Object.fromEntries(Object.entries(values).map(([name,n])=>
 [name,Number(n)*100>=denominator?'active':'low']));
const usage={format:'doubles',regulation:'M-D',threshold:1,species:grade(counts,total),
 sets:Object.fromEntries(Object.entries(profiles).map(([id,profile])=>
  [id,Object.fromEntries(Object.entries(profile).map(([kind,values])=>[kind,grade(values,counts[id])]))]))};
fs.mkdirSync(root,{recursive:true});
const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
write(path.join(root,'metagame.json'),{sourceDigest:field.sourceDigest,trainingSheets:total,species:counts,profiles,
 acceptedEvents:field.events,rejected:field.rejected,archiveExcluded:field.archiveEvidence.excludedEvents,
 crossSplitDuplicates:field.crossSplitDuplicates,splits:Object.fromEntries(Object.entries(field.splits).map(([k,v])=>[k,v.length]))});
const dex=PS.Dex.forFormat(FORMAT_ID);
const assess=set=>assessSet(set,usage,name=>dex.moves.get(name));
const read=file=>importTeam(fs.readFileSync(repo+'/'+file,'utf8'));
const training=[...original].sort((a,b)=>digest(a.id).localeCompare(digest(b.id))).slice(0,16);
const bounded={...field,fullFieldDigest:digest(field),splits:{...field.splits,training}};
const corviknight=importTeam('Corviknight @ Occa Berry\nAbility: Mirror Armor\nLevel: 50\nEVs: 32 HP / 32 Def / 2 SpD\nCareful Nature\n- Brave Bird\n- Iron Head\n- Tailwind\n- Roost')[0];
const raichu=read('audit/008/sash-raichu-y.txt');
const teams={
 'directed-commander':[read('research/md/paired-007/curly-control.txt'),raichu.map(s=>s.species==='Sneasler'?corviknight:s)],
 'discovery-competitive':original.filter(r=>r.sets.every(s=>assess(s).status==='active')).slice(0,2).map(r=>r.sets),
 'discovery-exploration':[read('research/md/paired-007/discovery-control.txt'),read('audit/008/discovery-combined.txt')],
};
for(const [track,initial] of Object.entries(teams)){
 assert(initial.length===2&&initial.every(t=>validateTeam(t).ok));
 const directory=path.join(root,track);
 fs.mkdirSync(directory);
 const pool=original.flatMap(r=>r.sets);
 write(path.join(directory,'config.json'),{track,initial,pool,generations:1,populationSize:2,repeats:1,
 limits:{training:128,development:84,holdout:100}});
 write(path.join(directory,'field.json'),bounded);
 if(track.startsWith('discovery'))write(path.join(directory,'usage.json'),usage);
}
