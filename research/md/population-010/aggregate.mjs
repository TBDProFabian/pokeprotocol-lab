import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {rate,roundRobin} from './pairs.mjs';

const [input,output,...shards]=process.argv.slice(2);
const raw=fs.readFileSync(input);
const sha=createHash('sha256').update(raw).digest('hex');
const pool=JSON.parse(raw.toString()).splits.training;
const schedule=roundRobin(pool.length);
const seen=new Map();
const footprints=[];
for(const shard of shards){
 const bytes=fs.readFileSync(shard);
 const r=JSON.parse(bytes.toString());
 assert(r.sha===sha && r.rows.length===r.count*2);
 for(const [i,row] of r.rows.entries()){
  const idx=r.start+Math.floor(i/2), expected=schedule[idx];
  assert(expected&&row.index===idx&&row.side===(i%2?'p2':'p1')&&row.a===expected.a&&row.b===expected.b&&
   row.round===expected.round&&row.seed==='population-010:'+sha+':'+row.a+':'+row.b&&[0,.5,1].includes(row.points));
  const key=idx+':'+row.side;
  assert(!seen.has(key),'Duplicate shard coverage '+key);
  seen.set(key,row);
 }
 footprints.push({start:r.start,count:r.count,wallMs:r.wallMs,cpu:r.cpu,maxRssKiB:r.maxRssKiB,
  sha256:createHash('sha256').update(bytes).digest('hex')});
}
const games=[...seen.values()];
const strategicMoves=new Set(['Trick Room','Tailwind','Haze','Perish Song','Aurora Veil','Earthquake']);
const archetypes=pool.map(t=>[...new Set(t.sets.flatMap(s=>s.moves).filter(m=>strategicMoves.has(m)))].sort().join('/')||'other');
const opponents=Array.from({length:pool.length},()=>new Set());
for(const {a,b} of games){opponents[a].add(b);opponents[b].add(a);}
const ratings=rate(pool.length,games).map((r,i)=>({...r,id:pool[i].id,archetype:archetypes[i],
 archetypeCoverage:new Set([...opponents[i]].map(j=>archetypes[j])).size,
 eventCoverage:new Set([...opponents[i]].flatMap(j=>pool[j].occurrences.map(x=>x.eventId))).size,
 tournamentFinish:pool[i].occurrences.map(x=>({event:x.eventId,placement:x.placing,field:x.players,
  fraction:x.placing/x.players}))})).sort((a,b)=>b.rating-a.rating);
fs.writeFileSync(output,JSON.stringify({sha,games:games.length,pairings:games.length/2,target:schedule.length,footprints,ratings},null,2)+'\n',{flag:'wx'});
