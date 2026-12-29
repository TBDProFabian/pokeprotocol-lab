// Independent verification of the archived model, paired native evidence and frozen validation.
import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import {gunzipSync} from 'node:zlib';
import {fit,recommend} from './learner.mjs';
const folder=process.argv[2];assert(folder);
const read=n=>fs.readFileSync(path.join(folder,n)),sha=b=>createHash('sha256').update(b).digest('hex'),json=n=>JSON.parse(read(n));
const receipt=json('receipt.json'),gate=json('gate.json'),ts=json('training-summary.json');
for(const [n,digest] of Object.entries(receipt.retainedMembers))assert.equal(sha(read(n)),digest);
const decoded=n=>{const b=gunzipSync(Buffer.from(read(n+'.json.gz.b64').toString().trim(),'base64'));if(receipt.originalMembers[n+'.json'])assert.equal(sha(b),receipt.originalMembers[n+'.json']);return JSON.parse(b);};
const panel=decoded('panel'),model=decoded('model'),train=decoded('training'),val=decoded('validation'),proofs=decoded('proofs');
assert.equal(sha(gunzipSync(Buffer.from(read('model.json.gz.b64').toString().trim(),'base64'))),gate.modelSha256);
assert.equal(sha(gunzipSync(Buffer.from(read('panel.json.gz.b64').toString().trim(),'base64'))),gate.panelDigest);
assert.equal(sha(read('training-summary.json')),gate.trainSummarySha256);
assert.deepEqual(gate.identity,model.identity);assert.deepEqual(ts.identity,model.identity);
const prev='research/decision-memory/receipts/52598424520/';
const old=Array.from({length:4},(_,i)=>JSON.parse(fs.readFileSync(prev+'training-0'+i+'.json'))).flat().map(({proofs,...r})=>({...r,family:'source:'+r.foe}));
assert.equal(sha(fs.readFileSync(prev+'receipt.json')),model.identity.priorReceiptSha256);
assert.equal(old.length,200);assert.equal(train.length,680);assert.equal(val.length,368);assert.deepEqual(model,fit([...old,...train],model.identity));
const lookup=new Map([...panel.training,...panel.near,...panel.diffuse].map(f=>[f.id,f])),pr=new Map(proofs.map(p=>[p.nativeToken,p.proofs]));
assert.equal(pr.size,1048);
let games=0,attempts=0;const tokens=new Set(old.map(r=>r.nativeToken)),trainingRosters=new Set([...old,...train].map(r=>r.roster));
function check(r,arms){
 assert(!tokens.has(r.nativeToken));tokens.add(r.nativeToken);
 const f=lookup.get(r.foe);assert(f&&f.family===r.family&&f.kind===r.fold&&f.seeds.some(s=>s.nativeToken===r.nativeToken&&s.seed===r.seed&&s.side===r.side));
 const ps=pr.get(r.nativeToken);assert(ps);
 for(const a of arms){
  const b=r.battles[a],e=b.evidence;
  assert(e.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>e[k]===0));
  if(b.reusedFrom===null){games++;attempts+=e.attempts;const p=ps[a];assert(p&&p.win===b.win&&p.attempts===e.attempts&&p.applied===b.applied);
   if(r.decision){
    const chosen=a==='M'?r.recommendation.arm:a;assert.equal(p.traceDecision.choice,r.decision.alternatives[chosen==='A'?'base':chosen].choice);
    if(a!=='A')assert.equal(p.prefixSha256,ps.A.prefixSha256);
   }
  }else{const prev=r.battles[b.reusedFrom];assert.equal(b.win,prev.win);assert.deepEqual(b.evidence,prev.evidence);assert.equal(b.applied,prev.applied);}
 }
}
for(const r of train)check(r,['A','P','S']);assert.equal(games,ts.nativeGames);assert.equal(attempts,ts.nativeAttempts);
const counts={A:0,P:0,S:0};
for(const r of val){assert(!trainingRosters.has(r.roster));check(r,['A','M']);const rec=recommend(model,model.identity,r.decision);assert.deepEqual(rec,r.recommendation);counts[rec.arm]++;}
assert.equal(games,receipt.nativeGames);assert.equal(attempts,receipt.nativeAttempts);assert.equal(games-ts.nativeGames,gate.nativeGames);assert.equal(attempts-ts.nativeAttempts,gate.nativeAttempts);assert.deepEqual(counts,gate.recommendations);
const summarize=(rows,arm)=>{
 const material=rows.filter(r=>r.battles.A.ko[1]>0),changed=rows.filter(r=>r.battles[arm].applied);
 return {games:rows.length,eligible:rows.filter(r=>r.decision).length,changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,
 baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles[arm].win).length,
 rescued:rows.filter(r=>!r.battles.A.win&&r.battles[arm].win).length,regressed:rows.filter(r=>r.battles.A.win&&!r.battles[arm].win).length,
 materialLeadT2:material.length,materialLeadT2BaselineWins:material.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:material.filter(r=>r.battles[arm].win).length};
};
for(const a of ['P','S'])assert.deepEqual(summarize(train,a),ts.summary[a]);
for(const k of ['all','near-validation','diffuse-validation'])assert.deepEqual(summarize(k==='all'?val:val.filter(r=>r.fold===k),'M'),gate.summaries[k]);
const diagnostic={exactActionMatches:val.filter(r=>r.recommendation.ranked?.some(x=>x.exact>0)).length,compatibleStateMatches:val.filter(r=>r.recommendation.ranked?.some(x=>x.compatible>0)).length,maxFamilySupport:Math.max(0,...val.flatMap(r=>(r.recommendation.ranked??[]).map(x=>x.support)))};
assert.deepEqual(diagnostic,gate.diagnostic);
const m=gate.summaries.all;
assert.equal(gate.passed,m.changed>=12&&m.changedFamilies>=3&&m.rescued>=3&&m.rescued>=2*m.regressed&&m.candidateWins>m.baselineWins&&m.materialLeadT2CandidateWins>=m.materialLeadT2BaselineWins&&['near-validation','diffuse-validation'].every(k=>gate.summaries[k].candidateWins>=gate.summaries[k].baselineWins));
assert(!receipt.liveAuthorization&&!receipt.promoted&&!gate.liveAuthorization&&!gate.productionPolicyChanged);
console.log(JSON.stringify({verified:true,games,attempts,training:old.length+train.length,comparisons:model.samples.length,validation:val.length,recommendations:counts,gate:gate.passed,diagnostic}));
