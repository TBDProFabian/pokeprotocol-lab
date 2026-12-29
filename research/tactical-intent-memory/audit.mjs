import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {conceptKeys,uniqueSamples,support} from './concepts.mjs';
const dir='research/decision-memory-expansion/receipts/52604597497/';
const sha=b=>createHash('sha256').update(b).digest('hex'),read=n=>fs.readFileSync(dir+n);
const receipt=JSON.parse(read('receipt.json'));
assert.equal(receipt.run,52604597497);
for(const [n,h] of Object.entries(receipt.retainedMembers))assert.equal(sha(read(n)),h);
const bytes=gunzipSync(Buffer.from(read('model.json.gz.b64').toString().trim(),'base64'));
assert.equal(sha(bytes),receipt.originalMembers['model.json']);
const model=JSON.parse(bytes);
assert.equal(model.samples.length,325);
const distinct=uniqueSamples(model.samples);
assert.equal(distinct.length,274);
const eligible=distinct.map(s=>({s,keys:conceptKeys(s)})).filter(x=>x.keys);
function analyze(mode){
 const groups=new Map();
 for(const {s,keys} of eligible){const k=JSON.stringify(keys[mode]);const arr=groups.get(k)??[];arr.push(s);groups.set(k,arr);}
 const records=[...groups.entries()].map(([k,rows])=>({key:JSON.parse(k),...support(rows),tokens:rows.map(x=>x.token)}));
 // Internal family-out retrospective: simulate evidence lookup using other families only.
 // Not validation of win rate; the only outcome recorded is the already executed paired intervention.
 let assessed=0,rescued=0,regressed=0,unchanged=0;const assessedFamilies=new Set();
 for(const rows of groups.values())for(const r of rows){
  if(!support(rows.filter(s=>s.family!==r.family)).qualifying)continue;
  assessed++;assessedFamilies.add(r.family);
  if(r.alternativeWin&&!r.baseWin)rescued++;
  else if(!r.alternativeWin&&r.baseWin)regressed++;
  else unchanged++;
 }
 return {mode,groups:groups.size,multiFamily:records.filter(r=>r.families>=2).length,threeOrMore:records.filter(r=>r.families>=3).length,
  qualifying:records.filter(r=>r.qualifying).length,retrospective:{assessed,assessedFamilies:assessedFamilies.size,rescued,regressed,unchanged},
  patterns:records.filter(r=>r.families>=2).sort((a,b)=>b.families-a.families||b.comparisons-a.comparisons)};
}
const report={schema:'pokeprotocol.intent-memory-audit.v1',scope:'training-only diagnostic; prior validation not read; no new native battles or policy changes',sourceRun:receipt.run,sourceModelSha256:sha(bytes),codeSha256:sha(fs.readFileSync('research/tactical-intent-memory/concepts.mjs')),
 sourceEntries:model.samples.length,distinct:distinct.length,eligible:eligible.length,excluded:distinct.length-eligible.length,eligibleOutcomes:support(eligible.map(x=>x.s)),modes:['transition','contextual','intent'].map(analyze),
 productionPolicyChanged:false,liveAuthorization:false};
const dest=process.argv[2]??'research/tactical-intent-memory/audit.json';
fs.writeFileSync(dest,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,eligibleOutcomes:{rescued:report.eligibleOutcomes.rescued,regressed:report.eligibleOutcomes.regressed},modes:report.modes.map(({patterns,...r})=>r)},null,2));
