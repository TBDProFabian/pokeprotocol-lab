import assert from 'node:assert/strict';
import fs from 'node:fs';
import {importTeam,exportTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {runBattles} from '../src/engine/runner.ts';

const [fieldFile,campaigns,engineRoot,out]=process.argv.slice(2);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const field=read(fieldFile);
assert(field.observed&&process.env.POKEPROTOCOL_BATTLE_EVIDENCE==='1');
const tracks=['directed-commander','discovery-competitive','discovery-exploration'];
const fixtures=[];
for(const track of tracks){
 const dir=campaigns+'/'+track;
 const status=read(dir+'-status.json');
 assert.equal(status.phase,'frozen');
 const comparison=read(status.directory+'/journal/step-000001.json').payload;
 const excluded=new Set(read(dir+'/field.json').splits.development.map(r=>r.compositionId));
 const probes=field.splits.development.filter(r=>!excluded.has(r.compositionId));
 for(const team of comparison.comparison)fixtures.push({track,role:team.id===comparison.incumbent?'incumbent':'challenger',sets:team.sets,probes});
 if(track==='directed-commander'){
  const load=file=>importTeam(fs.readFileSync(engineRoot+'/'+file,'utf8'));
  const frozen=load('audit/009/frozen.txt');
  const bird=load('audit/009/reina-corviknight.txt').find(s=>s.species==='Corviknight');
  const birdTeam=frozen.map(s=>s.species==='Sneasler'?bird:s);
  const replaceMove=(sets,species,from,to)=>sets.map(s=>s.species===species?
   {...s,moves:s.moves.map(m=>m===from?to:m)}:s);
  fixtures.push({track,role:'009-regidrago',sets:frozen,probes},
   {track,role:'009-regidrago-corviknight',sets:birdTeam,probes},
   {track,role:'corviknight-taunt',sets:replaceMove(birdTeam,'Corviknight','Roost','Taunt'),probes},
   {track,role:'rillaboom-pivot',sets:replaceMove(frozen,'Rillaboom','Knock Off','U-turn'),probes});
 }
}
function bulkSpread(team){
 return team.map(s=>{
  const evs={...s.evs};
  let moved=0;
  for(const stat of ['spe','atk','spa']){
   const amount=Math.min(8-moved,evs[stat],32-evs.hp);
   evs[stat]-=amount;evs.hp+=amount;moved+=amount;
  }
  return {...s,evs};
 });
}
const matches=[], jobs=[];
for(const f of fixtures)for(const p of f.probes)for(const variant of ['inferred','bulk'])for(const side of ['p1','p2']){
 const opponent=variant==='bulk'?bulkSpread(p.sets):p.sets;
 assert(validateTeam(f.sets).ok&&validateTeam(opponent).ok);
 const seed='010-robust:'+p.id;
 matches.push({track:f.track,role:f.role,id:p.id,event:p.eventId,variant,side,seed,
  ground:p.sets.some(s=>s.moves.some(m=>['Earthquake','High Horsepower','Earth Power','Stomping Tantrum'].includes(m))),
  haze:p.sets.some(s=>s.moves.includes('Haze'))});
 jobs.push({id:jobs.length,p1:side==='p1'?f.sets:opponent,p2:side==='p2'?f.sets:opponent,
  p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed,keepLog:true});
}
const results=await runBattles(jobs,{workers:2});
assert.equal(results.length,jobs.length);
const rows=results.map((r,i)=>{
 assert.equal(r.id,i);
 assert(r.evidence?.selectionVerified&&['win','tie'].includes(r.evidence.termination)&&
 r.evidence.events.every(e=>e.accepted&&e.kind!=='fallback'));
 const m=matches[i], p=r[m.side];
 return {...m,points:r.endedBy==='tie'?.5:Number(r.winner===m.side),
  leads:p.leads,brought:p.brought,megaTurn:p.stats.megaTurn,switches:p.stats.switches,
  actions:r.log.filter(l=>/^\|(?:turn|move|switch|drag|-mega)\|/.test(l))};
});
const imports=Object.fromEntries(fixtures.map(f=>{
 const paste=exportTeam(f.sets);
 assert.equal(packTeam(importTeam(paste)),packTeam(f.sets));
 return [f.track+'/'+f.role,paste];
}));
fs.writeFileSync(out,JSON.stringify({confirmation:false,imports,rows}),{flag:'wx'});
