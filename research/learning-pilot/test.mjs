import test from 'node:test';
import assert from 'node:assert/strict';
import {reflect,validate,partition,decide} from './memory.mjs';
const row={base:'guard',choice:'hit',kind:'drop-guard',prefer:false,phase:'behind',converged:true,margin:-.03};
const cases=(n,positive,offset=0)=>Array.from({length:n},(_,i)=>({...row,foe:i+offset,baseWin:!positive,trial:positive}));
test('events are indivisible and split is order independent for distinct sizes',()=>{
 const a=[0,1,2,3].flatMap(event=>Array.from({length:event+1},(_,i)=>({event,id:event*10+i})));
 const p=partition(a);
 assert.equal(new Set(Object.values(p).flat()).size,10);
 for(const f of a)assert.equal(Object.values(p).filter(g=>a.some(x=>x.event===f.event&&g.includes(x.id))).length,1);
 assert.deepEqual(partition(a.slice().reverse()).test.sort(),p.test.sort());
});
test('repeat games against one opponent cannot confer authority',()=>{
 assert.deepEqual(reflect(cases(12,true).map(x=>({...x,foe:1}))),[]);
});
test('opposite evidence and low sample sizes quarantine lessons',()=>{
 const training=reflect(cases(6,true));
 assert(training.length);
 for(const verification of [cases(2,true,50),cases(6,false,50),[]]){
  const bank=validate(training,verification);
  assert(!bank.some(x=>x.accepted));
  assert.equal(decide(row,'D',bank).pick,row.base);
 }
});
test('only memory arms may promote an independently supported lesson',()=>{
 const bank=validate(reflect(cases(5,true)),cases(3,true,10));
 const old=JSON.stringify(bank);
 assert.deepEqual(['A','B','C','D'].map(k=>decide(row,k,bank).pick),['guard','guard','hit','hit']);
 for(const changed of [{margin:-1},{converged:false}])assert.equal(decide({...row,...changed},'D',bank).pick,'guard');
 assert.equal(JSON.stringify(bank),old);
});
test('negative lesson veto and rollback preserve original decisions',()=>{
 const r={...row,prefer:true};
 const convert=a=>a.map(x=>({...x,prefer:true}));
 const bank=validate(reflect(convert(cases(4,false))),convert(cases(4,false,9)));
 assert.equal(decide(r,'B',bank).pick,'hit');
 assert.equal(decide(r,'D',bank).pick,'guard');
 assert.equal(decide(r,'D',[]).pick,'hit');
});
