import {test} from 'node:test';import assert from 'node:assert/strict';
import {source} from './evaluate.mjs';import {describe,reflect,fit,recommend} from './memory.mjs';
const original=source().rows.find(r=>r.decision&&['P','S'].some(a=>describe(r.decision,a)?.keys.length));
const arm=['P','S'].find(a=>describe(original.decision,a)?.keys.length);
const d=structuredClone(original.decision);d.alternatives.P=d.alternatives[arm];d.alternatives.S=d.alternatives.base;
const identity={test:'fixtures-only'};
function row(i,baseWin,alternativeWin,family='f'+i,event='e'+i%2){
 const r=structuredClone(original);r.nativeToken='fixture-'+i;r.family=family;r.event=event;r.decision=structuredClone(d);
 r.battles.P=structuredClone(r.battles[arm]);r.battles.A.win=baseWin;r.battles.P.win=alternativeWin;return r;
}
test('reflect preserves positive, negative and unchanged outcomes; explanations are hypotheses',()=>{
 for(const [a,b,k] of [[false,true,'rescued'],[true,false,'regressed'],[true,true,'both-win'],[false,false,'both-lose']]){
  const e=reflect(row(0,a,b),'P');assert.equal(e.outcome,k);assert.equal(e.observed.from,d.alternatives.base.facts.actions.find((x,i)=>x.move!==d.alternatives.P.facts.actions[i].move||x.nativeTarget!==d.alternatives.P.facts.actions[i].nativeTarget).move);
  assert(e.hypothesis);assert(e.eligible);
 }
});
test('learned workflow retrieves with family/event support and preserves actual decision-time alternatives',()=>{
 const m=fit([row(0,false,true),row(1,false,true),row(2,false,true)],identity);
 assert.equal(recommend(m,identity,d).arm,'P');assert(m.workflows.some(w=>w.steps.length>=5&&w.state==='provisional-positive'));
 assert.equal(recommend(m,{},d).arm,'A');assert.equal(recommend(m,identity,null).arm,'A');
});
test('counterevidence veto and repeated family/event cannot become positive',()=>{
 const n=fit([row(0,true,false),row(1,true,false),row(2,true,false)],identity);
 const r=recommend(n,identity,d);assert.equal(r.arm,'A');assert(r.candidates.some(c=>c.state==='veto'));
 for(const rows of [[row(0,false,true,'same'),row(1,false,true,'same'),row(2,false,true,'same')],[row(0,false,true,'f0','same'),row(1,false,true,'f1','same'),row(2,false,true,'f2','same')]])
 assert.equal(recommend(fit(rows,identity),identity,d).arm,'A');
});
test('unsafe interactions and score violations fail closed; invalid and duplicate receipts rejected',()=>{
 const m=fit([row(0,false,true),row(1,false,true),row(2,false,true)],identity);
 const bad=structuredClone(d);bad.facts.gravity=true;assert.equal(recommend(m,identity,bad).arm,'A');
 const low=structuredClone(d);low.alternatives.P.eval.score=low.alternatives.base.eval.score-1;assert.throws(()=>recommend(m,identity,low),/neighborhood/);
 const dup=row(0,false,true);assert.throws(()=>fit([dup,dup],identity));assert.throws(()=>fit([{...dup,kind:'new-synthetic-validation'}],identity));
 dup.battles.P.evidence.fallbacks=1;assert.throws(()=>fit([dup],identity));
});
test('unrelated field detail does not force a new workflow, safety-critical change does',()=>{
 const m=fit([row(0,false,true),row(1,false,true),row(2,false,true)],identity),next=structuredClone(d);
 next.facts.terrain='some-other-observed-terrain';
 assert.equal(recommend(m,identity,next).arm,'P');
 next.facts.trickRoom=next.facts.trickRoom?0:2;assert.equal(recommend(m,identity,next).arm,'A');
});
