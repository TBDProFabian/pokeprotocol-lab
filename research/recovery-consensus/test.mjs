import {test} from 'node:test';import assert from 'node:assert/strict';import {SCENARIOS,views,select} from './recovery.mjs';
const scores=x=>Object.fromEntries(SCENARIOS.map((k,i)=>[k,{score:x[i]}]));
const base={choice:'A',scores:scores([0,0,0,0,0,0])};
test('promote research hypothesis only under scenario consensus and limited downside',()=>{
 const good={choice:'B',scores:scores([-.05,.1,.11,.12,.13,.14])},fragile={choice:'C',scores:scores([1,-.3,1,1,1,1])},rare={choice:'D',scores:scores([.9,.9,0,0,0,0])};
 const x=select(base,[good,fragile,rare]);assert.equal(x.chosen.choice,'B');assert.equal(x.qualified,1);
 assert.equal(select(base,[fragile,rare]).chosen,null);
});
test('views preserve own exact fields, hide real opposing stats, use only legal illustrative SP',()=>{
 const view={me:{mons:[{stats:{hp:100}}]},opp:{mons:[{evsKnown:false,set:{species:'Test',evs:{hp:2}}}]}},snap=structuredClone(view);
 for(const [name,v] of views(view)){assert.deepEqual(v.me,view.me);if(name!=='assumed')assert.equal(Object.values(v.opp.mons[0].set.evs).reduce((n,s)=>n+s,0),66);}
 assert.deepEqual(view,snap);view.opp.mons[0].hp=23;assert.throws(()=>views(view),/hidden opponent/);
});
