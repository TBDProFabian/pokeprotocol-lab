import test from 'node:test';
import assert from 'node:assert/strict';
import {coverage,assess,qualifies} from './coverage.mjs';
test('unique counter is more valuable than interchangeable backup',()=>{
 const full=coverage([[1,0],[0,1],[0,.9]],['unique','answer','backup'],['threatA','threatB']);
 const withoutUnique=coverage([[0,1],[0,.9]],['answer','backup'],['threatA','threatB']);
 const withoutBackup=coverage([[1,0],[0,1]],['unique','answer'],['threatA','threatB']);
 assert(full.value-withoutUnique.value>full.value-withoutBackup.value);
 assert.equal(full.answers[0].best.species,'unique');
});
test('coverage bounded and order invariant',()=>{
 assert.deepEqual(coverage([[1,.4],[.5,.9]],['a','b'],['x','y']),coverage([[.5,.9],[1,.4]],['b','a'],['x','y']));
 assert.equal(coverage([],[],['x']).value,0);
 assert.equal(coverage([[1],[1]],['a','b'],['x']).value,1.25);
 assert.throws(()=>coverage([[NaN]],['a'],['x']));
});
test('paired risk gate rejects a superficially high mean with tail harm',()=>{
 const b=Array.from({length:48},(_,i)=>({world:Math.floor(i/4),enemy:'choice'+Math.floor(i%4/2),sample:i%2,score:0}));
 const c=b.map(x=>({...x,score:.4}));
 assert(qualifies(assess(c,b,'candidate','score')));
 c[0].score=-2;
 assert(!qualifies(assess(c,b,'candidate','score')));
 assert.throws(()=>assess(c.slice(1),b,'candidate','score'));
 const changed=c.map(x=>({...x}));changed[0].enemy='other';assert.throws(()=>assess(changed,b,'candidate','score'));
});
