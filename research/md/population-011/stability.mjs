import assert from 'node:assert/strict';
import fs from 'node:fs';
import {rate} from '../population-010/pairs.mjs';

const [fieldPath,output,...files]=process.argv.slice(2);
const {splits:{training}}=JSON.parse(fs.readFileSync(fieldPath));
const rows=files.flatMap(file=>JSON.parse(fs.readFileSync(file)).rows);
assert.equal(rows.length,46010,'Full verified matrix required');
const order=sample=>rate(training.length,sample).map((v,i)=>({...v,i}))
 .sort((a,b)=>b.rating-a.rating||a.i-b.i).map(r=>r.i);
const even=order(rows.filter(r=>r.round%2===0)), odd=order(rows.filter(r=>r.round%2===1)), full=order(rows);
const n=even.length;
const rankOdd=new Map(odd.map((v,i)=>[v,i]));
const spearman=1-6*even.reduce((s,v,i)=>s+(i-rankOdd.get(v))**2,0)/(n*(n*n-1));
const moves=['Trick Room','Tailwind','Haze','Perish Song','Aurora Veil','Earthquake'];
const tags=training.map(row=>[...new Set(row.sets.flatMap(s=>s.moves).filter(m=>moves.includes(m)))]);
const archetypes={};
for(const {a,b,points} of rows)for(const [actor,opp,score] of [[a,b,points],[b,a,1-points]]){
 for(const label of tags[actor].length?tags[actor]:['other'])for(const opposing of tags[opp].length?tags[opp]:['other']){
  const key=label+' / '+opposing;
  const group=archetypes[key]??={games:0,points:0};
  group.games++;group.points+=score;
 }
}
fs.writeFileSync(output,JSON.stringify({spearman,top10Overlap:even.slice(0,10).filter(x=>odd.slice(0,10).includes(x)).length,
 top10:full.slice(0,10).map(i=>training[i].id),archetypes},null,2)+'\n',{flag:'wx'});
