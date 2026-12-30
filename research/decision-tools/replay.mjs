import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {observe,recall} from './tools.mjs';
const dir=process.argv[2],read=n=>fs.readFileSync(dir+'/'+n,'utf8').trim();
const receipt=JSON.parse(read('receipt.json'));
const bytes=gunzipSync(Buffer.from(receipt.chunks['rows.json'].map(read).join(''),'base64'));
const hash=x=>createHash('sha256').update(x).digest('hex');
assert.equal(hash(bytes),receipt.originalMembers['rows.json']);
const version=hash(JSON.stringify(JSON.parse(read('gate.json')).identity));
const rows=JSON.parse(bytes);assert.equal(rows.length,12);
const report=rows.map(r=>{
 const d=r.battles.A.scanned[0].details,original=JSON.stringify(d);
 assert.equal(observe(d),null);
 const result=observe(d,'shadow');
 assert.equal(result.status,'ok');
 assert.equal(JSON.stringify(d),original);
 const shuffled={...d,traces:d.traces.slice().reverse()};
 assert.deepEqual(observe(shuffled,'shadow'),result);
 for(const traces of [d.traces.slice(1),[d.traces[1],...d.traces.slice(1)],[{...d.traces[0],support:NaN},...d.traces.slice(1)]]){
  assert.equal(observe({...d,traces},'shadow').status,'invalid-evidence');
 }
 return {version,root:d.root,family:r.family,...result};
});
assert.equal(new Set(report.map(r=>r.root)).size,12);
assert.equal(new Set(report.map(r=>r.family)).size,12);
console.log(JSON.stringify(report.map(r=>({...r,related:recall(report,r)})),null,2));
