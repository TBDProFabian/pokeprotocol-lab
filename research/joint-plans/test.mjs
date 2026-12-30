import {select} from './select.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const ids=['attack','attack','attack','attack','protect','auroraveil','tailwind'];
const full=ids.map((id,i)=>({choice:String(i),joint:[{kind:'move',id},{kind:'move',id:'attack'}]}));
const legal=full.map(x=>x.choice);
const run=(conditions={},weather='',p=legal.slice(0,5))=>select('0',p,full,legal,conditions,weather);
test('recover a discarded support action within four slots',()=>{
 const r=run();assert.deepEqual(r.trial,['0','1','2','6']);
 assert.deepEqual(r.stages.tailwind,{eligible:1,afterSlot:0,control:0,trial:1});
 assert.equal(run({},'snow').trial[3],'5');
 assert.equal(run({tailwind:1}).trial[3],'4');
});
test('no forced substitution when covered',()=>{
 const r=run({},'',['6','4','1']);assert.deepEqual(r.trial,r.original);
});
test('reject incomplete grid',()=>assert.throws(()=>select('0',legal,full.slice(0,5),legal,{},'')));
