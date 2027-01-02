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

import {reassess} from './memory.mjs';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
test('persistent bank reproduces from training and verification records only',()=>{
 const file=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
 const raw=file('memory-v1.json');
 assert.equal(createHash('sha256').update(raw.trim()).digest('hex'),'db93395ae207a33e764ae8b4311fe529f8d949355ea832e0886b9f943df4cd50');
 const saved=JSON.parse(raw);
 const rows=gunzipSync(Buffer.from(file('reflection.gz.b64'),'base64')).toString().trim().split('\n').map(JSON.parse);
 assert.equal(rows.length,403);
 for(const r of rows){
  assert(['train','verify'].includes(r.stage));
  assert(saved.pilotSplit[r.stage].includes(r.foe));
  assert(!saved.pilotSplit.test.includes(r.foe));
 }
 assert.deepEqual(validate(reflect(rows.filter(r=>r.stage==='train')),rows.filter(r=>r.stage==='verify')),saved.lessons);
});
test('reassessment can preserve protection under threat and favor a trade while behind',()=>{
 const r={...row,rank:1,defense:[-.4,0],offense:.4,confidence:.9};
 assert.equal(reassess({...r,goal:'survive'},'adaptive',[]).pick,'guard');
 assert.equal(reassess({...r,goal:'trade'},'adaptive',[]).pick,'hit');
 assert.equal(reassess({...r,goal:'trade'},'verifiedOnly',[]).pick,'guard');
});

import * as contextual from './context.mjs';
test('context learning does not use recommender approval or absolute actions',()=>{
 const a={...row,goal:'survive'};
 const b={...a,prefer:true,choice:'another',base:'different'};
 assert.deepEqual(contextual.keys(a),contextual.keys(b));
});
test('negative evidence can change reasoning and cannot promote an action',()=>{
 const r={...row,prefer:true,goal:'survive',margin:.12,confidence:.9};
 const rows=offset=>cases(5,false,offset).map(x=>({...x,goal:r.goal}));
 const bank=contextual.validate(contextual.reflect(rows(0)),rows(20));
 assert.equal(contextual.contextual(r,'calibrated',[]).pick,r.choice);
 const veto=contextual.contextual(r,'calibrated',bank);
 assert.equal(veto.pick,r.base);assert(veto.changedByMemory);
 assert.equal(contextual.contextual(r,'riskOnly',bank).pick,r.base);
});
test('rejected new lessons stay inert',()=>{
 const r={...row,goal:'pressure',confidence:.7,margin:.02};
 const lesson={key:contextual.keys(r)[0],direction:1,accepted:false};
 assert.equal(contextual.contextual(r,'calibrated',[lesson]).pick,r.base);
});
