import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {assess,qualifies} from '../matchup-role-value/coverage.mjs';
const folder=process.argv[2],read=n=>fs.readFileSync(path.join(folder,n)),sha=b=>createHash('sha256').update(b).digest('hex'),r=JSON.parse(read('receipt.json'));
for(const [n,h] of Object.entries(r.retainedMembers))assert.equal(sha(read(n)),h);
function unpack(n){const b=['gate.json','fixture.json'].includes(n)?read(n):gunzipSync(Buffer.from(r.chunks[n].map(x=>read(x).toString().trim()).join(''),'base64'));assert.equal(sha(b),r.originalMembers[n]);return JSON.parse(b);}
const gate=unpack('gate.json'),fixture=unpack('fixture.json'),root=unpack('recovered-root.json');
assert(fixture.passed&&fixture.publicCommanderInvariance);assert.equal(fixture.states.length,2);
assert.equal(fixture.commanderSearchBranches,192);
for(const state of fixture.states){
 assert(state.releaseVerified);
 for(const [key,alive,available,latent] of [['ordinary',4,4,0],['commanded',4,3,1],['boostCleared',4,3,1],['hostFainted',3,3,0]]){
  const a=state[key].availability.own;
  assert.equal(a.alive,alive);assert.equal(a.available.length,available);assert.equal(a.latent.length,latent);
  assert.equal(a.alive,a.available.length+a.latent.length);
  if(latent){assert.equal(a.latent[0].species,'Tatsugiri');assert.equal(a.latent[0].hostSpecies,'Dondozo');}
 }
}
assert.equal(root.identity.fixtureSha256,r.originalMembers['fixture.json']);
for(const name of ['search','value','availability','runner'])assert.equal(root.identity[name+'Sha256'],sha(fs.readFileSync('research/actor-dependency/'+(name==='runner'?'run':name)+'.mjs')));
const prior='research/matchup-role-value/receipts/52730166917/',p=JSON.parse(fs.readFileSync(prior+'receipt.json'));
const pb=gunzipSync(Buffer.from(p.chunks['native-replays.json'].map(n=>fs.readFileSync(prior+n,'utf8').trim()).join(''),'base64'));assert.equal(sha(pb),p.originalMembers['native-replays.json']);
const prev=JSON.parse(pb).find(x=>x.foe===gate.foe&&x.arm==='A');assert(prev);
assert.deepEqual(root.trace,prev.trace);assert.equal(root.evidence.attempts,root.trace.length);assert(root.evidence.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>root.evidence[k]===0));assert.equal(gate.nativeAttempts,root.evidence.attempts);
assert.deepEqual(root.previous,prev.scanned.find(x=>x.details.reason==='sandbox-rejected').details);
const d=root.recommendation;assert.equal(d.root,gate.sourceRoot);assert.equal(d.traces.length,gate.completedBranches);
const choices=[...new Set(d.traces.map(t=>t.choice))];assert.equal(d.traces.length,48*choices.length);
const base=d.traces.filter(t=>t.choice===d.base.choice);
for(const field of ['material','role']){
 const ranked=choices.filter(x=>x!==d.base.choice).map(c=>assess(d.traces.filter(t=>t.choice===c),base,c,field)).sort((a,b)=>b.mean-a.mean||a.choice.localeCompare(b.choice));
 assert.deepEqual(d[field],ranked);assert.deepEqual(field==='role'?d.alternative:d.materialAlternative,ranked.find(qualifies)??null);
}
const coupled=d.traces.filter(t=>t.availability?.own.latent.length||t.availability?.opponent.latent.length);
assert.equal(coupled.length,gate.coupledBranches);
for(const t of coupled)for(const [side,a] of Object.entries(t.availability)){
 assert.equal(a.alive,a.available.length+a.latent.length);
 for(const p of a.latent){assert(!a.available.some(x=>x.slot===p.slot));assert(!(side==='own'?t.opponent:t.own).answers.some(x=>x.target===p.species));}
}
assert(gate.passed&&r.passed&&gate.baselineIdentical&&!gate.productionPolicyChanged&&!gate.liveAuthorization);
console.log(JSON.stringify({verified:true,fixtureSides:fixture.states.length,commanderSearchBranches:fixture.commanderSearchBranches,rootBranches:gate.completedBranches,coupledBranches:gate.coupledBranches,baselineIdentical:gate.baselineIdentical}));
