import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import {runBattles} from '../src/engine/runner.ts';
const field=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8')).teams;
const jobs=Array.from({length:40},(_,i)=>({id:i,p1:field[i%10].sets,p2:field[(i+3)%10].sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'audit-workers-'+i}));
console.log(JSON.stringify({visibleParallelism:os.availableParallelism(),cpuQuota:fs.readFileSync('/sys/fs/cgroup/cpu.max','utf8').trim()}));
let reference;
for(const workers of [1,2,4]){
 const start=performance.now();const result=await runBattles(jobs,{workers});const seconds=(performance.now()-start)/1000;
 const summary=result.map(x=>[x.id,x.winner,x.turns,x.endedBy,x.p1.stats.invalid+x.p2.stats.invalid]);
 if(reference)assert.deepEqual(summary,reference);else reference=summary;
 console.log(JSON.stringify({workers,battles:result.length,seconds,battlesPerSecond:result.length/seconds,capped:result.filter(x=>x.endedBy==='turncap').length,invalid:summary.reduce((n,x)=>n+x[4],0)}));
}
