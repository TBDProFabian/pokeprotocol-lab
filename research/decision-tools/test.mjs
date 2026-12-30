import test from 'node:test';
import assert from 'node:assert/strict';
import {solve,observe,recall} from './tools.mjs';
test('disabled mode never inspects input',()=>{
 assert.equal(observe(new Proxy({},{get(){throw Error();}})),null);
 assert.throws(()=>observe({},'live'));
 assert.equal(observe({},'shadow').status,'unavailable');
});
test('matching pennies has no deterministic optimum',()=>{
 const r=solve([[[1,-1],[-1,1]]]);
 assert.deepEqual(r.weights,[.5,.5]);assert.equal(r.gap,0);
});
test('a hidden team cannot select our strategy',()=>{
 const r=solve([[[1,1],[-1,-1]],[[-1,-1],[1,1]]]);
 assert.equal(r.lower,0);
});
test('opponent can condition on its own team',()=>{
 const r=solve([[[1,-1]],[[-1,1]]]);assert(r.lower===-1&&r.converged);
});
test('known dominant action, invalid payoffs, iteration cap',()=>{
 const r=solve([[[1,1],[0,0]]]);assert(r.weights[0]>.98);
 assert.throws(()=>solve([[[NaN,0]]]));
 assert.throws(()=>solve([[[1]]]));
 const hard=solve([[[1000,1000],[0,0]]]);
 assert.equal(hard.iterations,1024);assert(!hard.converged);
});
test('retrieval isolates versions, roots and families, and copies records',()=>{
 const q={family:'a',version:'v',root:'1',lesson:{goals:['pivot'],worst:-1,passed:false}};
 const b={...q,root:'2',family:'b'};
 const results=recall([b,b,{...b,version:'old',root:'3',family:'c'},{...b,root:'1'},{...b,family:'a'}],q);
 assert.equal(results.length,1);results[0].lesson.goals.pop();assert.equal(b.lesson.goals.length,1);
});
