// Rebuild the retained action memory and verify matched evidence independently
// of expiring workflow ZIPs. The model may abstain everywhere; don't call that improvement.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fit,recommend} from './learner.mjs';
const folder=process.argv[2];assert(folder);
const read=n=>fs.readFileSync(path.join(folder,n)),json=n=>JSON.parse(read(n)),sha=n=>createHash('sha256').update(read(n)).digest('hex');
const receipt=json('receipt.json'),model=json('model.json'),gate=json('gate.json'),selection=json('selection.json'),panel=json('panel.json');
for(const [member,digest] of Object.entries(receipt.retainedMembers))assert.equal(sha(member),digest);
assert.equal(sha('model.json'),gate.modelSha256);assert.equal(sha('panel.json'),gate.panelDigest);assert.equal(sha('selection.json'),gate.selectionSha256);
const train=Array.from({length:4},(_,i)=>json('training-0'+i+'.json')).flat();
assert.equal(train.length,200);assert.deepEqual(fit(train,model.identity),model);
const val=Array.from({length:2},(_,i)=>json('validation-0'+i+'.json')).flat();
assert.equal(val.length,96);
let attempts=0,games=0;const tokens=new Set(),counts={A:0,P:0,S:0};
function check(r,arms){
 assert(!tokens.has(r.nativeToken));tokens.add(r.nativeToken);
 for(const arm of arms){
  const b=r.battles[arm],e=b.evidence;assert(e.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>e[k]===0));
  if(b.reusedFrom===null){games++;attempts+=e.attempts;assert(r.proofs?.[arm]);}
  else {const prev=r.battles[b.reusedFrom];assert.equal(b.win,prev.win);assert.deepEqual(b.evidence,prev.evidence);if(r.decision)assert.equal(b.applied,prev.applied);}
 }
}
for(const r of train)check(r,['A','P','S']);
assert.equal(games,selection.nativeGames);assert.equal(attempts,selection.nativeAttempts);
const lookup=new Map(panel.panel.map(x=>[x.id,x])),rosters=new Set(train.map(r=>r.roster));
let baseline=0,fixed=0,memory=0;
for(const r of val){
 const f=lookup.get(r.foe);assert(f&&f.seeds.some(s=>s.nativeToken===r.nativeToken&&s.seed===r.seed&&s.side===r.side));assert(!rosters.has(r.roster));
 check(r,Object.keys(r.battles).filter(a=>!['fixed','memory'].includes(a)));
 const rec=recommend(model,model.identity,r.decision);assert.deepEqual(rec,r.recommendation);counts[rec.arm]++;
 baseline+=Number(r.battles.A.win);fixed+=Number(r.battles.fixed.win);memory+=Number(r.battles.memory.win);
}
assert.equal(games,receipt.nativeGames);assert.equal(attempts,receipt.nativeAttempts);assert.deepEqual(counts,gate.recommendations);
assert.equal(baseline,gate.memory.baselineWins);assert.equal(fixed,gate.fixed.candidateWins);assert.equal(memory,gate.memory.candidateWins);
assert(!receipt.liveAuthorization&&!receipt.promoted);
console.log(JSON.stringify({verified:true,games,attempts,training:train.length,concreteComparisons:model.samples.length,novelValidation:val.length,recommendations:counts,baselineWins:baseline,memoryWins:memory,fullRerunGate:gate.passed}));
