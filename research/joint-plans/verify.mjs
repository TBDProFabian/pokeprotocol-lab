import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {assess,qualifies} from '../matchup-role-value/coverage.mjs';
const folder=process.argv[2],read=n=>fs.readFileSync(path.join(folder,n)),sha=b=>createHash('sha256').update(b).digest('hex'),r=JSON.parse(read('receipt.json'));
for(const [n,h] of Object.entries(r.retainedMembers))assert.equal(sha(read(n)),h);
function unpack(n){const b=['gate.json','audit.json'].includes(n)?read(n):gunzipSync(Buffer.from(r.chunks[n].map(x=>read(x).toString().trim()).join(''),'base64'));assert.equal(sha(b),r.originalMembers[n]);return JSON.parse(b);}
const gate=unpack('gate.json'),audit=unpack('audit.json'),panel=unpack('panel.json'),rows=unpack('rows.json'),raw=unpack('native-replays.json'),reflections=unpack('reflections.json');
const hashFile=p=>sha(fs.readFileSync(p));
assert(audit.passed&&audit.roleAntisymmetry&&audit.supportAntisymmetry&&audit.publicOutputsIdentical);
assert.equal(gate.identity.auditSha256,r.originalMembers['audit.json']);
for(const name of ['search','value','option','runner'])assert.equal(gate.identity[name+'Sha256'],hashFile((['search','runner'].includes(name)?'research/joint-plans/':'research/support-potential/')+(name==='runner'?'run':name)+'.mjs'));
assert.equal(gate.panelSha256,r.originalMembers['panel.json']);assert.deepEqual(gate.identity,panel.identity);
assert.equal(rows.length,12);assert.equal(panel.selected.length,12);assert.equal(new Set(rows.map(x=>x.family)).size,12);
const priorDir='research/tactical-fact-memory/receipts/52612274993/',prior=JSON.parse(fs.readFileSync(priorDir+'receipt.json'));
const pbytes=gunzipSync(Buffer.from(prior.chunks.training.map(n=>fs.readFileSync(priorDir+n,'utf8').trim()).join(''),'base64'));
assert.equal(sha(pbytes),prior.originalMembers['training.json']);
const exposed=new Map(JSON.parse(pbytes).map(x=>[x.nativeToken,x])),lookup=new Map(panel.selected.map(x=>[x.nativeToken,x])),index=new Map(raw.map(x=>[[x.seed,x.foe,x.arm].join('|'),x]));assert.equal(index.size,raw.length);
const excluded=new Set(),excludedTokens=new Set();
for(const dir of ['research/public-lookahead/receipts/52669689294/','research/recovery-consensus/receipts/52657482168/','research/matchup-role-value/receipts/52730166917/']){
 const rec=JSON.parse(fs.readFileSync(dir+'receipt.json')),p=gunzipSync(Buffer.from(rec.chunks['panel.json'].map(n=>fs.readFileSync(dir+n,'utf8').trim()).join(''),'base64'));
 assert.equal(sha(p),rec.originalMembers['panel.json']);for(const row of JSON.parse(p).selected){excludedTokens.add(row.nativeToken);if(dir.includes('matchup-role-value'))excluded.add(row.family);}
}
const refs=new Map(reflections.map(x=>[x.nativeToken,x]));
function checkReplay(row,arm){
 const k=[row.seed,row.foe,arm].join('|'),x=index.get(k);assert(x);index.delete(k);
 assert(x.evidence.valid&&['rejected','recovered','defaults','fallbacks'].every(k=>x.evidence[k]===0));
 assert.equal(x.evidence.attempts,x.trace.length);
 const {events,trace,decision,seed,foe,side,...compact}=x;
 assert.deepEqual({...compact,reusedFrom:null},row.battles[arm]);assert.deepEqual(decision,row.decision);
 assert.equal(side,row.side);assert.equal(x.trace.filter(t=>t.request==='preview').length,2);
 assert.equal(x.trace.find(t=>t.side===row.side&&t.request==='preview').choice,'team '+row.own.map(i=>i+1).join(''));
 assert.equal(x.trace.find(t=>t.side!==row.side&&t.request==='preview').choice,'team '+row.opp.map(i=>i+1).join(''));
 assert(events.some(t=>t.startsWith('|win|')));return x;
}
const valid=[],seen=new Set();
for(const row of rows){
 assert(!seen.has(row.nativeToken)&&!excluded.has(row.family)&&!excludedTokens.has(row.nativeToken));seen.add(row.nativeToken);
 const f=lookup.get(row.nativeToken),p=exposed.get(row.nativeToken);assert(f&&p);
 for(const k of ['seed','side','nativeToken','foe','family','event','roster','own','opp','priorBaselineWin','priorBaselineKO'])assert.deepEqual(f[k],row[k]);
 assert.equal(p.battles.A.win,row.priorBaselineWin);assert.deepEqual(p.battles.A.ko,row.priorBaselineKO);
 const a=checkReplay(row,'A');assert(!a.applied&&a.win===row.priorBaselineWin);assert.deepEqual(a.ko,row.priorBaselineKO);
 for(const scan of a.scanned){
  const details=scan.details;if(!details.traces?.length)continue;valid.push(details);
  const choices=[...new Set(details.traces.map(t=>t.choice))];assert.equal(details.traces.length,48*choices.length);
  const base=details.traces.filter(t=>t.choice===details.base.choice);
  const {original,trial}=details.portfolio;
  assert.deepEqual(original.slice(0,3),trial.slice(0,3));
  assert.deepEqual(choices,[...new Set([...original,...trial])]);
  assert.equal(original[0],details.base.choice);
  for(const list of [original,trial]){
   assert.equal(list.length,4);assert.equal(new Set(list).size,4);
   const field=list===original?'role':'support';
   const ranked=list.filter(x=>x!==details.base.choice).map(c=>assess(details.traces.filter(t=>t.choice===c),base,c,'support')).sort((a,b)=>b.mean-a.mean||a.choice.localeCompare(b.choice));
   assert.deepEqual(field==='role'?details.control:details.support,ranked);assert.deepEqual(field==='support'?details.alternative:details.controlAlternative,ranked.find(qualifies)??null);
  }
  const round=x=>Math.round(x*1e6)/1e6;
  for(const t of details.traces){
   assert(Number.isFinite(t.material)&&Number.isFinite(t.role));
   if(t.terminal){assert.equal(t.material,t.role);assert.equal(t.role,t.support);}
   else{assert.equal(t.coverageDelta,round(t.own.value-t.opponent.value));assert(Math.abs(t.role-round(Math.max(-4,Math.min(4,t.material+.6*t.coverageDelta))))<=1.1e-6);assert.equal(t.supportDelta,round(t.supportOptions.own.value-t.supportOptions.opponent.value));assert(Math.abs(t.support-round(Math.max(-4,Math.min(4,t.material+.6*t.coverageDelta+.3*t.supportDelta))))<=1.1e-6);}
  }
 }
 if(row.decision){
  const d=row.decision;assert.equal(d.turn,1);assert.equal(a.trace[d.index].choice,d.base.choice);assert.equal(a.trace[d.index].side,row.side);
  const e=refs.get(row.nativeToken);assert(e);refs.delete(row.nativeToken);assert.deepEqual(e.decision,d);
  assert.deepEqual(e.observed,{A:row.battles.A.win,B:row.battles.B.win,C:row.battles.C.win,ko:[row.battles.A.ko,row.battles.B.ko,row.battles.C.ko]});
 }
 for(const arm of ['B','C']){
  const selected=arm==='B'?row.decision?.controlAlternative:row.decision?.alternative,observed=row.battles[arm];
  if(!selected){assert.deepEqual(observed,{...row.battles.A,arm,reusedFrom:'A'});continue;}
  if(arm==='C'&&row.decision.controlAlternative?.choice===selected.choice){assert.deepEqual(observed,{...row.battles.B,arm:'C',reusedFrom:'B'});continue;}
  const b=checkReplay(row,arm);assert(b.applied);const d=row.decision;assert.equal(b.trace[d.index].choice,selected.choice);assert.equal(b.trace[d.index].side,row.side);assert.deepEqual(a.trace.slice(0,d.index),b.trace.slice(0,d.index));assert.equal(a.netBeforeDecision,b.netBeforeDecision);
 }
}
assert.equal(index.size,0);assert.equal(refs.size,0);
function summarize(rows,arm){
 const changed=rows.filter(r=>r.battles[arm].applied),rescued=changed.filter(r=>!r.battles.A.win&&r.battles[arm].win),regressed=changed.filter(r=>r.battles.A.win&&!r.battles[arm].win),early=rows.filter(r=>r.battles.A.ko[1]>0);
 return {games:rows.length,baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles[arm].win).length,changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,rescued:rescued.length,rescuedFamilies:new Set(rescued.map(r=>r.family)).size,regressed:regressed.length,baselinePositiveT2:early.length,candidatePositiveT2:rows.filter(r=>r.battles[arm].ko[1]>0).length,materialLeadT2BaselineWins:early.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:early.filter(r=>r.battles[arm].win).length};
}
const summary=arm=>({all:summarize(rows,arm),losses:summarize(rows.filter(r=>!r.priorBaselineWin),arm),wins:summarize(rows.filter(r=>r.priorBaselineWin),arm)});
const B=summary('B'),C=summary('C'),all=C.all;assert.deepEqual(gate.summaries,{B,C});assert.equal(C.losses.games,6);assert.equal(C.wins.games,6);
const passed=all.changed>=3&&all.changedFamilies>=3&&all.rescued>=2&&all.rescuedFamilies>=2&&all.rescued>=2*all.regressed&&all.candidateWins>all.baselineWins&&all.candidateWins>B.all.candidateWins&&all.candidatePositiveT2>=all.baselinePositiveT2&&all.materialLeadT2CandidateWins>=all.materialLeadT2BaselineWins;
assert.equal(gate.passed,passed);assert.equal(r.passed,passed);assert.equal(raw.length,gate.nativeGames);assert.equal(raw.length,r.nativeGames);
assert.equal(raw.reduce((n,x)=>n+x.evidence.attempts,0),gate.nativeAttempts);
assert(!gate.productionPolicyChanged&&!gate.liveAuthorization&&!r.productionPolicyChanged&&!r.liveAuthorization);
assert.equal(gate.comparison.successfulRoots,valid.length);assert.equal(gate.comparison.branches,valid.reduce((n,x)=>n+x.traces.length,0));
assert.equal(gate.identity.selectorSha256,hashFile('research/joint-plans/select.mjs'));
assert.equal(valid.length,12);
const stages={};
for(const d of valid){
 for(const [goal,counts] of Object.entries(d.portfolio.stages)){
  const item=stages[goal]??={};
  for(const [stage,n] of Object.entries(counts))item[stage]=(item[stage]??0)+Number(n>0);
 }
 const add=d.portfolio.reason;
 if(add){
  const candidate=d.support.find(x=>x.choice===add.added);assert(candidate);
  console.log(add.goals.join('+'),add.rank,candidate.mean,candidate.positive,candidate.lowerQuartileMean,qualifies(candidate));
 }
}
assert.deepEqual(stages,gate.comparison.coverage);
assert.equal(gate.comparison.cellsPerArm,2304);
console.log(JSON.stringify({verified:true,nativeGames:gate.nativeGames,nativeAttempts:gate.nativeAttempts,comparison:gate.comparison,summaries:gate.summaries,passed}));
