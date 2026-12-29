// Rebuild a retained fitted model and validate its receipts without expiring CI artifacts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fit,recommend,profile,ARMS} from './advisor.mjs';
const folder=process.argv[2];assert(folder);
const read=n=>fs.readFileSync(path.join(folder,n)),json=n=>JSON.parse(read(n)),sha=n=>createHash('sha256').update(read(n)).digest('hex');
const receipt=json('receipt.json'),model=json('model.json'),gate=json('gate.json'),selection=json('selection.json'),panel=json('panel.json');
for(const [member,digest] of Object.entries(receipt.retainedMembers))assert.equal(sha(member),digest,member+' changed');
assert.equal(sha('model.json'),gate.modelSha256);assert.equal(sha('panel.json'),gate.panelDigest);assert.equal(sha('selection.json'),gate.selectionSha256);
const profiles=new Map(model.groups.map(g=>[g.profile.fingerprint,g.profile]));
const train=Array.from({length:4},(_,i)=>json('training-0'+i+'.json')).flat().map(r=>({...r,publicProfile:profiles.get(r.profileId)}));
assert.equal(train.length,200);
assert.deepEqual(fit(train,model.identity),model);
let attempts=0,games=0;
for(const r of train)for(const a of ARMS){const e=r.battles[a].evidence;assert(e.valid);attempts+=e.attempts;games++;}
assert.equal(games,receipt.trainingNativeGames);
const tokens=new Set(train.map(r=>r.nativeToken)),known=new Set(model.groups.map(g=>g.profile.species.join('|')));
const lookup=new Map(panel.panel.map(f=>[f.id,f]));
let b=0,m=0,f=0;const counts={A:0,B:0,C:0,D:0};
const validation=json('validation-compact.json');assert.equal(validation.length,96);
for(const r of validation){
 const p=lookup.get(r.foe);assert(p);const prof=profile(p.team);assert.deepEqual(prof,p.publicProfile);assert.equal(prof.fingerprint,r.profileId);
 assert(!known.has(prof.species.join('|'))&&!tokens.has(r.nativeToken));tokens.add(r.nativeToken);
 assert(p.seeds.some(s=>s.nativeToken===r.nativeToken&&s.seed===r.seed&&s.side===r.side));
 const a=recommend(model,model.identity,prof);assert.deepEqual(a,r.recommendation);
 counts[a.arm]++;
 for(const v of Object.values(r.battles)){assert(v.evidence.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>v.evidence[k]===0));attempts+=v.evidence.attempts;games++;}
 b+=Number(r.battles.A.win);m+=Number(r.battles[a.arm].win);f+=Number(r.battles[selection.chosen].win);
}
assert.equal(games,receipt.trainingNativeGames+receipt.validationNativeGames);assert.equal(attempts,receipt.nativeAttempts);
assert.deepEqual(counts,gate.recommendations);assert.equal(b,gate.memory.baselineWins);assert.equal(m,gate.memory.candidateWins);assert.equal(f,gate.fixed.candidateWins);
assert(!receipt.promoted&&!receipt.liveAuthorization);
console.log(JSON.stringify({verified:true,games,attempts,modelRosters:model.groups.length,training:train.length,novelValidation:validation.length,recommendations:counts,baselineWins:b,memoryWins:m,fullRerunGate:gate.passed}));
