import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {runBattles} from '../src/engine/runner.ts';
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
const rows=results.map((r,i)=>{
 assert.equal(r.id,i);
 assert(r.evidence?.selectionVerified&&['win','tie'].includes(r.evidence.termination)&&
  r.evidence.events.every(e=>e.accepted&&e.kind!=='fallback')&&r.p1.stats.invalid+r.p2.stats.invalid===0);
 const m=matches[i];
 return {...m,points:r.endedBy==='tie'?.5:Number(r.winner===m.side),
  preview:['p1','p2'].map(s=>({lead:r[s].leads,brought:r[s].brought,megaTurn:r[s].stats.megaTurn,
   switches:r[s].stats.switches})),
  actions:r.log.filter(l=>/^\|(?:turn|move|switch|drag|-mega)\|/.test(l))};
});
const ratings=rate(pool.length,rows).map((r,i)=>({...r,id:pool[i].id,
 placements:pool[i].occurrences.map(o=>({event:o.eventId,placing:o.placing,players:o.players})),
 archetypes:[...new Set(pool[i].sets.flatMap(s=>s.moves).filter(m=>['Tailwind','Trick Room','Haze','Perish Song','Aurora Veil','Earthquake'].includes(m)))].sort()}));
const data={sha,start,count,total:pairs.length,wallMs:performance.now()-begin,cpu:process.cpuUsage(cpu),
 maxRssKiB:process.resourceUsage().maxRSS,rows,ratings};
const temporary=destination+'.'+process.pid+'.tmp';
fs.writeFileSync(temporary,JSON.stringify(data),{flag:'wx',flush:true});
try{fs.linkSync(temporary,destination);}finally{fs.unlinkSync(temporary);}
console.log(JSON.stringify({destination,games:rows.length,wallMs:data.wallMs,cpu:data.cpu,maxRssKiB:data.maxRssKiB}));
