import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex'),folder=process.argv[2],read=n=>fs.readFileSync(path.join(folder,n));
const r=JSON.parse(read('receipt.json'));
for(const [n,h] of Object.entries(r.retainedMembers))assert.equal(sha(read(n)),h);
function unpack(n){const b=n==='gate.json'?read(n):gunzipSync(Buffer.from(r.chunks[n].map(x=>read(x).toString().trim()).join(''),'base64'));assert.equal(sha(b),r.originalMembers[n]);return JSON.parse(b);}
const gate=unpack('gate.json'),results=unpack('results.json'),source='research/public-lookahead/receipts/52669689294/';
const prior=JSON.parse(fs.readFileSync(source+'receipt.json'));
assert.equal(gate.sourceReceiptSha256,sha(fs.readFileSync(source+'receipt.json')));
assert.equal(gate.stressSourceSha256,sha(fs.readFileSync('research/public-lookahead-stress/stress.mjs')));
assert.equal(gate.runnerSha256,sha(fs.readFileSync('research/public-lookahead-stress/run.mjs')));
const priorBytes=gunzipSync(Buffer.from(prior.chunks['rows.json'].map(n=>fs.readFileSync(source+n,'utf8').trim()).join(''),'base64'));
assert.equal(sha(priorBytes),prior.originalMembers['rows.json']);
const cases=new Map(JSON.parse(priorBytes).filter(x=>x.decision).map(x=>[x.nativeToken,x]));
const round=x=>Math.round(x*1e6)/1e6,mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
for(const x of results){
 const prev=cases.get(x.nativeToken);assert(prev);cases.delete(x.nativeToken);
 assert.equal(x.priorObservation,prev.battles.B.win?'rescued':'regressed');
 const d=x.report;assert.equal(d.root,prev.decision.root);assert.equal(d.baseline,prev.decision.base.choice);assert.equal(d.candidate,prev.decision.alternative.choice);
 assert(x.evidence.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>x.evidence[k]===0));
 const seen=new Set();
 for(const t of d.traces){
  const key=[t.world,t.opposingChoice,t.sample].join('|');assert(!seen.has(key));seen.add(key);
  assert.equal(t.cells[0].choice,d.baseline);assert.equal(t.cells[1].choice,d.candidate);
  assert.equal(t.one,round(t.cells[1].one-t.cells[0].one));assert.equal(t.two,round(t.cells[1].two-t.cells[0].two));
 }
 const ts=d.traces,expected=ts.length?{cells:ts.length,mean:round(mean(ts.map(x=>x.two))),worst:Math.min(...ts.map(x=>x.two)),positive:ts.filter(x=>x.two>0.001).length,worlds:Array.from({length:12},(_,i)=>{const xs=ts.filter(t=>t.world===i);return {id:i,cells:xs.length,mean:xs.length?round(mean(xs.map(t=>t.two))):null,worst:xs.length?Math.min(...xs.map(t=>t.two)):null};})}:null;
 assert.deepEqual(d.stats,expected);
 assert.equal(d.robust,!!expected&&expected.cells===72&&d.skips.length===0&&expected.mean>=.15&&expected.worst>=-.5&&expected.positive>=45&&expected.worlds.every(x=>x.mean>0));
}
assert.equal(cases.size,0);assert.equal(gate.cases,results.length);assert.equal(results.length,7);
assert.equal(gate.nativeBaselineReplays,results.length);assert.equal(gate.nativeAttempts,results.reduce((n,x)=>n+x.evidence.attempts,0));
assert.equal(gate.pairedCells,results.reduce((n,x)=>n+x.report.traces.length,0));assert.equal(gate.skips,results.reduce((n,x)=>n+x.report.skips.length,0));
assert.deepEqual(gate.robust,results.filter(x=>x.report.robust).map(x=>({foe:x.foe,priorObservation:x.priorObservation})));
assert(!r.productionPolicyChanged&&!r.liveAuthorization&&!gate.productionPolicyChanged&&!gate.liveAuthorization);
console.log(JSON.stringify({verified:true,cases:results.length,pairedCells:gate.pairedCells,skips:gate.skips,robust:gate.robust,nativeAttempts:gate.nativeAttempts}));
