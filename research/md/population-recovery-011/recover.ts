import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {runBattles} from '../src/engine/runner.ts';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {PINS} from '../src/engine/pins.ts';
import {roundRobin,rate} from './pairs.mjs';

const [input, output, startText, countText]=process.argv.slice(2);
const raw=fs.readFileSync(input), field=JSON.parse(raw.toString());
const sha=createHash('sha256').update(raw).digest('hex');
assert(field.observed && process.env.POKEPROTOCOL_BATTLE_EVIDENCE==='1');
assert.deepEqual(field.engine,PINS);
const pool=field.splits.training;
const pairs=roundRobin(pool.length);
const start=Number(startText), count=Number(countText);
assert(Number.isInteger(start)&&start>=0&&Number.isInteger(count)&&count>0&&count<=1024&&start+count<=pairs.length);
fs.mkdirSync(output,{recursive:true});
const destination=output+'/'+sha+'-'+start+'-'+count+'.json';
if(fs.existsSync(destination)){
 const prior=JSON.parse(fs.readFileSync(destination,'utf8'));
 assert(prior.sha===sha&&prior.start===start&&prior.count===count&&prior.rows.length===count*2&&
  prior.rows.every((row,i)=>row.index===start+Math.floor(i/2)&&row.side===(i%2?'p2':'p1')));
 console.log('Verified completed shard '+destination);
 process.exit(0);
}
const matches=pairs.slice(start,start+count).flatMap((pair,i)=>['p1','p2'].map(side=>({
 ...pair,side,index:start+i,seed:'population-010:'+sha+':'+pair.a+':'+pair.b})));
const begin=performance.now(), cpu=process.cpuUsage();
const results=await runBattles(matches.map((m,id)=>({
 id,p1:pool[m.side==='p1'?m.a:m.b].sets,p2:pool[m.side==='p2'?m.a:m.b].sets,
 p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:m.seed,keepLog:true
})),{workers:2});
assert.equal(results.length,matches.length);
const clean=r=>r.evidence?.selectionVerified&&r.evidence.events.every(e=>e.accepted&&e.kind!=='fallback')&&
 r.p1.stats.invalid+r.p2.stats.invalid===0;
const terminal=r=>['win','tie'].includes(r.evidence?.termination);
assert(!fs.existsSync('data/field.json'),'Direct continuation requires the same default worker prior');
const dex=loadDex();
const invalid=[], extended=[];
const rows=results.map((initial,i)=>{
 assert.equal(initial.id,i);
 const match=matches[i];
 let r=initial;
 if(clean(r)&&r.evidence.termination==='turn-cap'){
  const a=makePlayer({type:'heuristic'},dex,hash32(match.seed+'|p1'));
  const b=makePlayer({type:'heuristic'},dex,hash32(match.seed+'|p2'));
  const replay=playBattle({p1:pool[match.side==='p1'?match.a:match.b].sets,
   p2:pool[match.side==='p2'?match.a:match.b].sets,players:[a.player,b.player],assume:[a.assume,b.assume],
   seed:match.seed,keepLog:true,maxTurns:240});
  const stable=replay.evidence?.events.length>=r.evidence.events.length &&
   JSON.stringify(replay.evidence.events.slice(0,r.evidence.events.length))===JSON.stringify(r.evidence.events);
  assert(stable,'Extended replay diverged before the original cap');
  r={...replay,id:i};
  extended.push({...match,oldTurns:initial.turns,newTurns:r.turns,termination:r.evidence.termination});
 }
 if(!clean(r)||!terminal(r)){
  invalid.push({...match,termination:r.evidence?.termination,turns:r.turns,
   choices:r.evidence?.events.filter(e=>!e.accepted||e.kind==='fallback')});
  return null;
 }
 const m=matches[i];
 return {...m,points:r.endedBy==='tie'?.5:Number(r.winner===m.side),
  preview:['p1','p2'].map(s=>({lead:r[s].leads,brought:r[s].brought,megaTurn:r[s].stats.megaTurn,
   switches:r[s].stats.switches})),
  actions:r.log.filter(l=>/^\|(?:turn|move|switch|drag|-mega)\|/.test(l))};
});
const validRows=rows.filter(Boolean);
const ratings=rate(pool.length,validRows).map((r,i)=>({...r,id:pool[i].id,
 placements:pool[i].occurrences.map(o=>({event:o.eventId,placing:o.placing,players:o.players})),
 archetypes:[...new Set(pool[i].sets.flatMap(s=>s.moves).filter(m=>['Tailwind','Trick Room','Haze','Perish Song','Aurora Veil','Earthquake'].includes(m)))].sort()}));
const data={sha,start,count,total:pairs.length,wallMs:performance.now()-begin,cpu:process.cpuUsage(cpu),
 maxRssKiB:process.resourceUsage().maxRSS,rows,ratings,invalid,extended};
if(invalid.length){
 fs.writeFileSync(destination.replace('.json','.unresolved.json'),JSON.stringify(data),{flag:'wx',flush:true});
 throw Error('Unresolved native rows: '+JSON.stringify(invalid));
}
const temporary=destination+'.'+process.pid+'.tmp';
fs.writeFileSync(temporary,JSON.stringify(data),{flag:'wx',flush:true});
try{fs.linkSync(temporary,destination);}finally{fs.unlinkSync(temporary);}
console.log(JSON.stringify({destination,games:rows.length,wallMs:data.wallMs,cpu:data.cpu,maxRssKiB:data.maxRssKiB}));
