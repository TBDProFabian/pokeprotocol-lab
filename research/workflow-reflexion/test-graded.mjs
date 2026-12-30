import {test} from 'node:test';import assert from 'node:assert/strict';
import {source} from './evaluate.mjs';import {describe} from './memory.mjs';import {fit,recommend,distance,radius} from './graded.mjs';
const original=source().rows.find(r=>r.decision&&['P','S'].some(a=>describe(r.decision,a)?.keys.length));
const arm=['P','S'].find(a=>describe(original.decision,a)?.keys.length);
const d=structuredClone(original.decision);d.alternatives.P=d.alternatives[arm];d.alternatives.S=d.alternatives.base;
const identity={test:'graded-fixtures-only'};
function row(i,baseWin,alternativeWin,family='f'+i,event='e'+i%2){
 const r=structuredClone(original);r.nativeToken='fixture-'+i;r.family=family;r.event=event;r.decision=structuredClone(d);
 r.battles.P=structuredClone(r.battles[arm]);r.battles.A.win=baseWin;r.battles.P.win=alternativeWin;return r;
}
test('graded mechanism memory transfers small relevant differences; hard guard remains exact',()=>{
 const m=fit([row(0,false,true),row(1,false,true),row(2,false,true)],identity);
 assert.equal(recommend(m,identity,d).arm,'P');
 const x=describe(d,'P').facts,y=structuredClone(x);y.actorHP=Math.max(1,y.actorHP-3);y.partnerRisk=Math.min(1,y.partnerRisk+.03);
 assert(distance(x,y)<=radius);y.speedMode[0]=!y.speedMode[0];assert.equal(distance(x,y),Infinity);
 const altered=structuredClone(d);altered.facts.trickRoom=altered.facts.trickRoom?0:2;assert.equal(recommend(m,identity,altered).arm,'A');
});
test('negative family evidence vetoes, unsafe context rejects, and duplicate families cannot inflate evidence',()=>{
 const n=fit([row(0,true,false),row(1,true,false),row(2,true,false)],identity);assert(recommend(n,identity,d).candidates.some(c=>c.state==='veto'));
 const m=fit([row(0,false,true),row(1,false,true),row(2,false,true)],identity);
 const unsafe=structuredClone(d);unsafe.facts.gravity=true;assert.equal(recommend(m,identity,unsafe).arm,'A');
 assert.equal(recommend(fit([row(0,false,true,'one'),row(1,false,true,'one'),row(2,false,true,'one')],identity),identity,d).arm,'A');
 assert.equal(recommend(m,{test:'wrong'},d).arm,'A');
});
