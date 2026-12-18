import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {importTeam,validateTeam,exportTeam,packTeam} from '../src/engine/sets.ts';
import {digest,executableId} from './core.mjs';

const [repo, source, fieldFile, ratingsFile, output]=process.argv.slice(2);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(dir,name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const field=read(fieldFile);
assert(field.observed && field.splits.training.length===215);
const ratings=read(ratingsFile);
const prior=read(repo+'/audit/010/campaign-summary.json').checks;
const byId=new Map(field.splits.training.map(row=>[row.id,row]));
assert.equal(ratings.ratings.length,byId.size);
assert(ratings.ratings.every(r=>byId.has(r.id)));
const chosen=[];
for(let band=0;band<4;band++){
 const candidates=ratings.ratings.slice(Math.floor(band*215/4),Math.floor((band+1)*215/4));
 for(let i=0;i<2;i++){
  const used=new Set(chosen.map(row=>row.eventId)), variants=new Set(chosen.map(row=>row.archetype));
  const best=candidates.filter(r=>!chosen.some(o=>o.id===r.id)).sort((a,b)=>
   (Number(used.has(byId.get(a.id).eventId))+Number(variants.has(a.archetype)))-
   (Number(used.has(byId.get(b.id).eventId))+Number(variants.has(b.archetype)))||
   a.id.localeCompare(b.id))[0];
  chosen.push({...byId.get(best.id),archetype:best.archetype});
 }
}
const readTeam=file=>importTeam(fs.readFileSync(repo+'/'+file,'utf8'));
const curly=readTeam('research/md/paired-007/curly-control.txt'), regi=readTeam('audit/009/frozen.txt');
const pivot=readTeam('audit/010/directed-commander-rillaboom-pivot.txt');
const corvi=readTeam('audit/010/directed-commander-challenger.txt').find(s=>s.species==='Corviknight');
assert(corvi);
const bird=team=>team.map(s=>s.species==='Sneasler'?corvi:s);
const reina={curly,regidrago:regi,pivot,corviknight:bird(regi),combined:bird(pivot)};
fs.mkdirSync(output,{recursive:true});
for(const [name,sets] of Object.entries(reina)){
 assert(validateTeam(sets).ok);
 const paste=exportTeam(sets);
 assert.equal(packTeam(importTeam(paste)),packTeam(sets));
 fs.writeFileSync(output+'/reina-'+name+'.txt',paste,{flag:'wx'});
}
const panel=chosen.map(({archetype,...row})=>row);
const development=[...field.splits.development].sort((a,b)=>{
 const threats=r=>r.sets.flatMap(s=>s.moves).filter(m=>['Haze','Earthquake','High Horsepower','Moonblast','Dazzling Gleam'].includes(m)).length+
  r.sets.filter(s=>['Rillaboom','Heatran'].includes(s.species)).length;
 return threats(b)-threats(a)||a.id.localeCompare(b.id);
}).slice(0,8);
const reserve=field.splits.training.find(r=>!panel.some(t=>t.eventId===r.eventId||t.compositionId===r.compositionId));
assert(reserve);
for(const track of ['directed-commander','discovery-competitive','discovery-exploration']){
 const old=prior[track+'-status.json'].head, root=path.join(source,'checkpoint-'+old.manifest_sha256);
 execFileSync('python3',[repo+'/research/md/persistent-evolution/checkpoint_bundle.py','verify',root,'--sha256',old.manifest_sha256]);
 const config=read(root+'/config.json'), frozen=read(root+'/journal/step-000001.json'), trained=read(root+'/journal/step-000000.json');
 assert.equal(frozen.id,old.id);
 assert.equal(frozen.previous,trained.id);
 for(const record of [trained,frozen]){const {id,...body}=record;assert.equal(id,digest(body));}
 const incumbent=frozen.payload.comparison.find(t=>t.id===frozen.payload.incumbent).sets;
 const candidates=track==='directed-commander'?Object.values(reina):[incumbent,...trained.payload.population.map(t=>t.sets)];
 const initial=[...new Map(candidates.map(t=>[executableId(t),t])).values()];
 assert(initial.length>=2&&initial.every(t=>validateTeam(t).ok));
 const dest=path.join(output,track);
 fs.mkdirSync(dest);
 write(dest,'config.json',{...config,initial,populationSize:initial.length,generations:10,
  limits:{training:500,development:500,holdout:4},continuation:{
   sealedParent:old.manifest_sha256,frozenHead:old.id,priorPopulation:trained.payload.population.map(t=>t.id),
   generationOffset:config.continuation.generationOffset+trained.payload.generation,
   retiredHoldout:config.continuation.retiredHoldout,ratingCoverage:ratings.pairings,
   ratingDigest:digest(ratings),independentConfirmation:'pending new tournament events'}});
 write(dest,'field.json',{...field,splits:{training:panel,development,holdout:[reserve]}});
 if(track.startsWith('discovery'))fs.copyFileSync(root+'/usage.json',dest+'/usage.json',fs.constants.COPYFILE_EXCL);
}
write(output,'reina-five.json',reina);
