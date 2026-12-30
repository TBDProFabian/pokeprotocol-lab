import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {gunzipSync} from 'node:zlib';
import {fit,recommend} from './graded.mjs';
import {digest} from './memory.mjs';
import {fit as factFit,recommend as factRecommend} from '../tactical-fact-memory/learner.mjs';
export const dir='research/tactical-fact-memory/receipts/52612274993/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>fs.readFileSync(p);
export function source(){
 const receipt=JSON.parse(read(dir+'receipt.json'));
 assert.equal(receipt.run,52612274993);assert.equal(receipt.artifactSha256,'23d6234d6ccc0403af7d69dcca5592d0c1338472757ec81a08f47aacb09e5d74');
 assert(!receipt.promoted&&!receipt.liveAuthorization);
 // Deliberately only open exposed training and training-summary; never previous validation rows.
 const b=gunzipSync(Buffer.from(receipt.chunks.training.map(p=>{const b=read(dir+p);assert.equal(sha(b),receipt.retainedMembers[p]);return b.toString().trim();}).join(''),'base64'));
 assert.equal(sha(b),receipt.originalMembers['training.json']);
 const rows=JSON.parse(b),summary=JSON.parse(read(dir+'training-summary.json'));
 assert.equal(sha(read(dir+'training-summary.json')),receipt.retainedMembers['training-summary.json']);
 assert.equal(rows.length,880);assert(rows.every(r=>r.kind==='exposed-training'));assert.equal(new Set(rows.map(r=>r.family)).size,68);
 const identity={...summary.identity,sourceReceiptSha256:sha(read(dir+'receipt.json')),trainingSha256:sha(b),workflowLogicSha256:sha(read('research/workflow-reflexion/memory.mjs')),evaluationLogicSha256:sha(read('research/workflow-reflexion/evaluate-graded.mjs')),gradedLogicSha256:sha(read('research/workflow-reflexion/graded.mjs'))};
 return {rows,identity};
}
function summary(rows){
 const changed=rows.filter(r=>r.arm!=='A'),early=rows.filter(r=>r.earlyLead);
 return {games:rows.length,eligible:rows.filter(r=>r.eligible).length,baselineWins:rows.filter(r=>r.baseWin).length,workflowWins:rows.filter(r=>r.win).length,
  changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,changedEvents:new Set(changed.map(r=>r.event)).size,
  rescued:changed.filter(r=>!r.baseWin&&r.win).length,regressed:changed.filter(r=>r.baseWin&&!r.win).length,
  earlyLeadGames:early.length,earlyBaselineWins:early.filter(r=>r.baseWin).length,earlyWorkflowWins:early.filter(r=>r.win).length};
}
const pass=m=>m.changed>=12&&m.changedFamilies>=3&&m.changedEvents>=2&&m.rescued>=3&&m.rescued>=2*m.regressed&&m.workflowWins>m.baselineWins&&m.earlyWorkflowWins>=m.earlyBaselineWins;
function evaluate(rows,identity,groupKey){
 const keys=[...new Set(rows.map(r=>r[groupKey]))],cases=[],control=[],diagnostic={veto:0,unsafe:0,proposed:0,matched:0,abstained:0};
 for(const key of keys){
  const train=rows.filter(r=>r[groupKey]!==key),test=rows.filter(r=>r[groupKey]===key);
  assert(train.every(r=>r[groupKey]!==key)&&test.every(r=>r[groupKey]===key));
  const trainingTokens=new Set(train.map(r=>r.nativeToken));
  const model=fit(train,identity),strict=factFit(train,identity);
  assert(model.episodes.every(e=>e[groupKey]!==key&&!test.some(r=>r.nativeToken===e.token)));
  for(const r of test){
   assert(!trainingTokens.has(r.nativeToken));const rec=recommend(model,identity,r.decision),old=factRecommend(strict,identity,r.decision);
   const result=rec=>({token:r.nativeToken,family:r.family,event:r.event,eligible:!!r.decision,arm:rec.arm,
    baseWin:r.battles.A.win,win:r.battles[rec.arm].win,earlyLead:r.battles.A.ko[1]>0,recommendation:rec});
   const a=result(rec),b=result(old);cases.push(a);control.push(b);
   if(rec.candidates?.some(c=>c.state==='veto'))diagnostic.veto++;
   if(rec.candidates?.some(c=>c.state==='unsafe'))diagnostic.unsafe++;
   if(rec.candidates?.some(c=>c.state==='proposed'))diagnostic.proposed++;
   if(rec.candidates?.some(c=>c.matches.length))diagnostic.matched++;
   if(rec.arm==='A')diagnostic.abstained++;
  }
 }
 assert.equal(cases.length,rows.length);assert.equal(new Set(cases.map(r=>r.token)).size,rows.length);
 const stats=summary(cases),strict=summary(control);
 return {groupKey,folds:keys.length,stats,strict,diagnostic,passed:pass(stats),cases,control};
}
if(process.argv[1]&&path.basename(process.argv[1])==='evaluate-graded.mjs'){
 const {rows,identity}=source(),model=fit(rows,identity);
 const family=evaluate(rows,identity,'family'),event=evaluate(rows,identity,'event');
 const states=xs=>Object.fromEntries([...new Set(xs.map(x=>x.state))].sort().map(k=>[k,xs.filter(x=>x.state===k).length]));
 const outcome=Object.fromEntries(['rescued','regressed','both-win','both-lose'].map(k=>[k,model.episodes.filter(e=>e.outcome===k).length]));
 const positive=model.workflows.filter(w=>w.state==='provisional-positive'),negative=model.workflows.filter(w=>w.state==='counterevidence');
 const brief=({cases,control,...r})=>r;
 const gate={schema:'pokeprotocol.workflow-reflexion-evaluation.v1',identity,sourceRows:rows.length,episodes:model.episodes.length,eligibleEpisodes:model.episodes.filter(e=>e.eligible).length,
  outcome,workflows:model.workflows.length,states:states(model.workflows),positive:positive.map(w=>({id:w.id,kind:w.kind,scope:w.scope,support:w.support})),negative:negative.map(w=>({id:w.id,kind:w.kind,scope:w.scope,support:w.counterevidence})),
  family:brief(family),event:brief(event),passed:family.passed&&event.passed,modelDigest:digest(model),
  scope:'exploratory grouped out-of-fold evaluation on exposed training; second candidate after observing first grouped diagnostic; not independent validation',
  productionPolicyChanged:false,liveAuthorization:false};
 const out=process.argv[2]??'reports/workflow-reflexion-graded';fs.mkdirSync(out,{recursive:true});
 for(const [name,val] of Object.entries({model,gate,family,event}))fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(val)+'\n',{flag:'wx'});
 console.log(JSON.stringify({episodes:gate.episodes,eligibleEpisodes:gate.eligibleEpisodes,outcome,workflows:gate.workflows,states:gate.states,family:gate.family,event:gate.event,passed:gate.passed},null,2));
}
