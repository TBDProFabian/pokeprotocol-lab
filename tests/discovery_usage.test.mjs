import test from 'node:test';
import assert from 'node:assert/strict';
import {assessSet,roleProblems} from '../research/shared/discovery_usage_gate.ts';
const known={species:{rillaboom:'active',politoed:'low'},
 sets:{rillaboom:{ability:{grassysurge:'active',overgrow:'low'},nature:{adamant:'active'},move:{fakeout:'active',woodhammer:'active',grassyglide:'active',uturn:'active',knockoff:'low'}}}};
const moves=name=>({name,category:'Physical'});
const base={species:'Rillaboom',ability:'Grassy Surge',nature:'Adamant',moves:['Fake Out','Wood Hammer','Grassy Glide','U-turn']};
test('distinguishes a low form, nature without observations, measured ability, and rare move',()=>{
 assert.equal(assessSet(base,known,moves).status,'active');
 assert.equal(assessSet({...base,nature:'Serious'},known,moves).status,'unmeasured');
 assert.equal(assessSet({...base,species:'Politoed'},known,moves).low[0].kind,'species');
 assert.equal(assessSet({...base,ability:'Overgrow'},known,moves).low[0].kind,'ability');
 assert.equal(assessSet({...base,moves:[...base.moves.slice(0,3),'Knock Off']},known,moves).low[0].kind,'move');
});
test('flags Modest Rillaboom, preserves a Defense-based attacking role',()=>{
 assert.equal(assessSet({...base,nature:'Modest'},known,moves).status,'incoherent');
 assert.deepEqual(roleProblems({...base,nature:'Bold',moves:['Body Press','Foul Play']},moves),[]);
});
