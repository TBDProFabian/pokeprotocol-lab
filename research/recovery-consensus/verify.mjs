import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {select,SCENARIOS} from './recovery.mjs';
const folder=process.argv[2];assert(folder);
const read=n=>fs.readFileSync(path.join(folder,n)),sha=b=>createHash('sha256').update(b).digest('hex'),r=JSON.parse(read('receipt.json'));
for(const [n,h] of Object.entries(r.retainedMembers))assert.equal(sha(read(n)),h);
function unpack(n){const b=n==='gate.json'?read(n):gunzipSync(Buffer.from(r.chunks[n].map(x=>read(x).toString().trim()).join(''),'base64'));assert.equal(sha(b),r.originalMembers[n]);return JSON.parse(b);}
const gate=unpack('gate.json'),panel=unpack('panel.json'),rows=unpack('rows.json'),raw=unpack('native-replays.json'),reflections=unpack('reflections.json');
const hashFile=p=>sha(fs.readFileSync(p));
assert.equal(gate.identity.recoverySha256,hashFile('research/recovery-consensus/recovery.mjs'));
assert.equal(gate.identity.runnerSha256,hashFile('research/recovery-consensus/run.mjs'));
assert.equal(gate.identity.factReceiptSha256,hashFile('research/tactical-fact-memory/receipts/52612274993/receipt.json'));
assert.equal(gate.identity.workflowReceiptSha256,hashFile('research/workflow-reflexion/receipt/receipt.json'));
assert.equal(gate.panelSha256,r.originalMembers['panel.json']);assert.deepEqual(panel.identity,gate.identity);
assert.equal(gate.identity.priorPurposeReceiptSha256,hashFile('research/purpose-directed-decisions/receipts/52656637655/receipt.json'));
assert.equal(panel.selected.length,40);assert.equal(rows.length,40);
assert.equal(new Set(rows.map(r=>r.family)).size,40);
const priorDir='research/tactical-fact-memory/receipts/52612274993/';
const prior=JSON.parse(fs.readFileSync(priorDir+'receipt.json'));
const pbytes=gunzipSync(Buffer.from(prior.chunks.training.map(n=>fs.readFileSync(priorDir+n,'utf8').trim()).join(''),'base64'));
assert.equal(sha(pbytes),prior.originalMembers['training.json']);
const exposed=new Map(JSON.parse(pbytes).map(x=>[x.nativeToken,x])),lookup=new Map(panel.selected.map(x=>[x.nativeToken,x])),index=new Map(raw.map(x=>[[x.seed,x.foe,x.arm].join('|'),x]));assert.equal(index.size,raw.length);
const tokens=new Set(),refs=new Map(reflections.map(e=>[e.nativeToken,e]));assert.equal(refs.size,reflections.length);
function checkReplay(row,arm){
 const k=[row.seed,row.foe,arm].join('|'),x=index.get(k);assert(x);index.delete(k);
 const b=row.battles[arm];assert.equal(x.side,row.side);
 assert(x.evidence.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>x.evidence[k]===0));
 assert.equal(x.evidence.attempts,x.trace.length);
 const {events,trace,decision,...compact}=x;
 const {seed,foe,side,...rest}=compact;
 assert.deepEqual({...rest,reusedFrom:null},b);assert.deepEqual(decision,row.decision);
 assert.equal(x.trace.filter(t=>t.request==='preview').length,2);
 assert.equal(x.trace.find(t=>t.side===row.side&&t.request==='preview').choice,'team '+row.own.map(i=>i+1).join(''));
 assert.equal(x.trace.find(t=>t.side!==row.side&&t.request==='preview').choice,'team '+row.opp.map(i=>i+1).join(''));
 assert(events.some(t=>t.startsWith('|win|')));
 return x;
}
for(const row of rows){
 assert(!tokens.has(row.nativeToken));tokens.add(row.nativeToken);
 const f=lookup.get(row.nativeToken),p=exposed.get(row.nativeToken);assert(f&&p);
 for(const k of ['seed','side','nativeToken','foe','family','event','roster','own','opp','priorBaselineWin','priorBaselineKO'])assert.deepEqual(f[k],row[k]);
 assert.equal(p.battles.A.win,row.priorBaselineWin);assert.deepEqual(p.battles.A.ko,row.priorBaselineKO);assert.equal(p.family,row.family);
 const a=checkReplay(row,'A');assert(!a.applied&&a.win===row.priorBaselineWin);assert.deepEqual(a.ko,row.priorBaselineKO);
 if(row.decision){
  const d=row.decision,b=checkReplay(row,'B'),e=refs.get(row.nativeToken);assert(e&&b.applied);refs.delete(row.nativeToken);
  assert(d.turn>=1&&d.turn<=10);
  assert.equal(d.position.position,'behind');assert.deepEqual(d.scenarios,SCENARIOS);
  const c=select(d.base,[d.alternative]);assert.deepEqual(c.chosen,d.judgment);
  const qualified=d.candidates.filter(x=>x.metrics.positive>=4&&x.metrics.mean>=.05&&x.metrics.worst>=-.20&&x.metrics.assumed>=-.15).sort((a,b)=>b.metrics.mean-a.metrics.mean||b.metrics.worst-a.metrics.worst||b.metrics.positive-a.metrics.positive||a.choice.localeCompare(b.choice));
  assert.equal(qualified.length,d.qualified);assert.deepEqual(qualified[0],d.judgment);

  assert.equal(a.trace[d.index].choice,d.base.choice);assert.equal(b.trace[d.index].choice,d.alternative.choice);assert.equal(a.trace[d.index].side,row.side);assert.equal(b.trace[d.index].side,row.side);
  assert.deepEqual(a.trace.slice(0,d.index),b.trace.slice(0,d.index));assert.equal(a.netBeforeDecision,b.netBeforeDecision);
  assert.deepEqual(e.observed,{baselineWin:a.win,alternativeWin:b.win,netKOAtDecision:[a.netAtDecision,b.netAtDecision]});assert.deepEqual(e.evidence,d.judgment.metrics);

 }else{assert.deepEqual(row.battles.B,{...row.battles.A,arm:'B',reusedFrom:'A'});}
}
assert.equal(refs.size,0);assert.equal(index.size,0);
function summarize(rows){
 const changed=rows.filter(r=>r.decision),rescued=changed.filter(r=>!r.battles.A.win&&r.battles.B.win),regressed=changed.filter(r=>r.battles.A.win&&!r.battles.B.win),early=rows.filter(r=>r.battles.A.ko[1]>0);
 return {games:rows.length,baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles.B.win).length,
  changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,rescued:rescued.length,rescuedFamilies:new Set(rescued.map(r=>r.family)).size,regressed:regressed.length,
  baselinePositiveT2:early.length,candidatePositiveT2:rows.filter(r=>r.battles.B.ko[1]>0).length,
  materialLeadT2BaselineWins:early.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:early.filter(r=>r.battles.B.win).length,
  immediateNetKOChange:changed.reduce((n,r)=>n+r.battles.B.netAtDecision-r.battles.A.netAtDecision,0)};
}
const all=summarize(rows),losses=summarize(rows.filter(r=>!r.priorBaselineWin)),wins=summarize(rows.filter(r=>r.priorBaselineWin));
assert.deepEqual(gate.summaries,{all,losses,wins});assert.equal(losses.games,20);assert.equal(wins.games,20);
const passed=all.changed>=12&&all.changedFamilies>=3&&all.rescued>=3&&all.rescuedFamilies>=3&&all.rescued>=2*all.regressed&&all.candidateWins>all.baselineWins&&all.candidatePositiveT2>=all.baselinePositiveT2&&all.materialLeadT2CandidateWins>=all.materialLeadT2BaselineWins;
assert.equal(passed,gate.passed);assert.equal(passed,r.passed);assert.equal(raw.length,r.nativeGames);assert.equal(raw.length,gate.nativeGames);
const attempts=raw.reduce((s,x)=>s+x.evidence.attempts,0);assert.equal(attempts,r.nativeAttempts);assert.equal(attempts,gate.nativeAttempts);
assert(!r.productionPolicyChanged&&!r.liveAuthorization&&!gate.productionPolicyChanged&&!gate.liveAuthorization);
console.log(JSON.stringify({verified:true,nativeGames:raw.length,attempts,changed:all.changed,rescued:all.rescued,regressed:all.regressed,passed,baselineWins:all.baselineWins,candidateWins:all.candidateWins}));
