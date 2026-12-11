import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
import {digest,executableId} from './core.mjs';

const [source,fieldFile,repo,output]=process.argv.slice(2);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const field=read(fieldFile);
assert(field.observed && field.format===FORMAT_ID);
const {training,development}=field.splits;
const dex=PS.Dex.forFormat(FORMAT_ID);
const unique=rows=>[...new Map(rows.map(row=>[executableId(row),row])).values()];
const write=(dir,file,value)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const oldAudit=read(repo+'/audit/009/summary.json');
fs.mkdirSync(output,{recursive:true});
for(const track of ['directed-commander','discovery-competitive','discovery-exploration']){
 const prior=oldAudit.checkpoints[track+'-status.json'];
 const root=path.join(source,'checkpoint-'+prior.sha256);
 execFileSync('python3',[repo+'/research/md/persistent-evolution/checkpoint_bundle.py','verify',root,'--sha256',prior.sha256]);
 const review=read(root+'/journal/step-000002.json');
 const frozen=read(root+'/journal/step-000001.json');
 const trained=read(root+'/journal/step-000000.json');
 assert(review.id===prior.id&&review.previous===frozen.id&&frozen.previous===trained.id);
 for(const record of [review,frozen,trained]){
  const {id,...entry}=record; assert.equal(id,digest(entry));
 }
 assert.equal(read(root+'/config.json').track,track);
 const useChallenger=track==='discovery-competitive';
 const incumbent=review.payload.teams.find(t=>t.id===(useChallenger?review.payload.candidate:review.payload.incumbent));
 const parents=unique([incumbent.sets,...trained.payload.population.map(t=>t.sets)]);
 if(track==='directed-commander'){
  const frozenTeam=importTeam(fs.readFileSync(repo+'/audit/009/frozen.txt','utf8'));
  const bird=importTeam(fs.readFileSync(repo+'/audit/009/reina-corviknight.txt','utf8')).find(s=>s.species==='Corviknight');
  parents.push(frozenTeam.map(s=>s.species==='Sneasler'?bird:s));
 }
 const setPool=training.flatMap(r=>r.sets);
 if(track==='discovery-exploration'){
  // Explore native-legal novel sets from the entire available species dex.
  // The native validator remains authoritative; no complete-roster coverage claim.
  for(const species of dex.species.all().filter(s=>s.exists && !s.isNonstandard && !s.battleOnly)){
   const learnset=Object.keys(dex.data.Learnsets[species.id]?.learnset??{});
   const support=learnset.filter(id=>dex.moves.get(id).category==='Status'&&id!=='protect');
   const attacks=learnset.filter(id=>dex.moves.get(id).basePower>=60);
   if(attacks.length<2||!support.length)continue;
   const sp=species.baseStats.spa>species.baseStats.atk;
   setPool.unshift({species:species.name,name:'',item:'Covert Cloak',ability:species.abilities[0],gender:'',
    nature:sp?'Modest':'Adamant',level:50,moves:['Protect',...attacks.slice(0,2).map(id=>dex.moves.get(id).name),dex.moves.get(support[0]).name],
    evs:{hp:16,atk:sp?0:32,def:0,spa:sp?32:0,spd:0,spe:18}});
  }
 }
 const dir=path.join(output,track);
 fs.mkdirSync(dir);
 const order=rows=>[...rows].sort((a,b)=>digest(['010',a.id]).localeCompare(digest(['010',b.id])));
 const tuners=order(training).slice(0,20);
 const probe=order(development).slice(0,12);
 // Placeholder required by the legacy journal schema, never scored or presented for confirmation.
 // It comes from a separate training event; Assignment 009 holdout never enters this bundle.
 const reserve=order(training.filter(r=>!tuners.some(t=>t.eventId===r.eventId||t.compositionId===r.compositionId))).slice(0,1);
 assert(reserve.length);
 assert(!reserve.some(r=>probe.some(o=>o.compositionId===r.compositionId)||tuners.some(o=>o.compositionId===r.compositionId)));
 const initial=unique(parents).filter(t=>validateTeam(t).ok);
 assert(initial.length>=2);
 write(dir,'config.json',{track,initial,pool:setPool,generations:1,populationSize:initial.length,repeats:1,
  limits:{training:1600,development:1600,holdout:4},
  continuation:{review:review.id,sealedParent:prior.sha256,generationOffset:trained.payload.generation,
   experimentalBaseline:incumbent.id,parents:trained.payload.population.map(t=>t.id),retiredHoldout:review.payload.holdoutDigest,
   independentConfirmation:'pending new tournament events'}});
 write(dir,'field.json',{...field,fullFieldDigest:digest(field),splits:{training:tuners,development:probe,holdout:reserve}});
 if(track.startsWith('discovery'))write(dir,'usage.json',read(root+'/usage.json'));
}
