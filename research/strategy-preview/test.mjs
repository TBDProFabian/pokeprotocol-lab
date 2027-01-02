import {plan} from './plan.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(file,n)=>JSON.parse(fs.readFileSync('research/offline/'+file+'.json','utf8')).find(x=>x.id===n).rows.map(([species,item,ability,nature,moves])=>({species,item,ability,nature,moves}));
const room=read('dec24',124),rain=read('sheets',25),sand=read('sheets',23),psy=read('sheets',19);
const neutral=Array.from({length:6},()=>({ability:'Pressure',moves:['Protect']}));
const foe=m=>[{moves:[m]},...neutral.slice(1)];
const missing=[2,6,3,5];
assert.deepEqual(plan(room,neutral,missing).next,[1,6,3,2]);
assert.deepEqual(plan(room,neutral,[2,6,1,5]).next,[1,6,2,5]);
assert(!plan(room,foe('Trick Room'),missing).changed);
assert(!plan(room,foe('Whirlwind'),missing).changed);
assert(!plan(room,neutral,[1,6,2,3]).changed);
assert.deepEqual(plan(rain,neutral,[6,1,3,2]).next,[6,3,1,2]);
assert(!plan(rain,sand,[6,1,3,2]).changed);
assert.deepEqual(plan(sand,neutral,[2,4,5,1]).next,[1,4,5,2]);
assert.deepEqual(plan(psy,neutral,[2,4,3,1]).next,[2,3,4,1]);
let count=0;
function visit(team,slots){
 if(slots.length<4){
  for(let i=1;i<=6;i++)if(!slots.includes(i))visit(team,[...slots,i]);
  return;
 }
 const before=JSON.stringify(slots);
 const a=plan(team,neutral,slots);
 assert.equal(JSON.stringify(slots),before);
 assert.deepEqual(a,plan(team,neutral.slice().reverse(),slots));
 assert(!plan(team,neutral,a.next).changed);
 if(a.strategy!=='room')assert.deepEqual([...slots].sort(),[...a.next].sort());
 count++;
}
for(const team of [room,rain,sand,psy])visit(team,[]);
console.log('Preview properties passed',count);
