// Offline evidence only. No runtime imports or policy updates.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {qualifies} from '../matchup-role-value/coverage.mjs';
function rows(dir){
 const read=n=>fs.readFileSync(dir+'/'+n,'utf8').trim();
 return JSON.parse(gunzipSync(Buffer.from(JSON.parse(read('receipt.json')).chunks['rows.json'].map(read).join(''),'base64')));
}
const prior=rows('research/support-potential/receipts/52800630578');
const lessons=rows(process.argv[2]).map((r,i)=>{
 const scan=x=>x.battles.A.scanned[0].details;
 const d=scan(r),old=scan(prior[i]);
 assert.equal(r.nativeToken,prior[i].nativeToken);
 assert.equal(d.root,old.root);
 assert.deepEqual(d.traces.filter(t=>d.portfolio.original.includes(t.choice)),old.traces);
 assert.deepEqual(d.control,old.support);
 const added=d.portfolio.reason;
 const a=added&&d.support.find(x=>x.choice===added.added);
 const failed=[];
 if(a){
  if(a.mean<0.15)failed.push('mean');
  if(a.positive<30)failed.push('positiveCells');
  if(a.lowerQuartileMean<-.5)failed.push('lowerQuartile');
  if(a.worst< -1.5)failed.push('worst');
  if(a.worlds.some(x=>x<-.1))failed.push('reserveOrSpread');
  assert.equal(!failed.length,qualifies(a));
 }
 return {root:d.root,lead:r.own.slice(0,2),added,mean:a?.mean,failed,
  selected:!!a&&d.alternative?.choice===a.choice,top:!!a&&d.support[0].choice===a.choice,
  status:'exposed diagnostic only',outcomes:['A','B','C'].map(k=>r.battles[k].win)};
});
console.log(JSON.stringify(lessons,null,2));
