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

test('mixed attacks, speed tradeoffs and inactive Commander are advisory only',async()=>{
 const {coherenceAdvisories,assessSet}=await import('../research/shared/discovery_usage_gate.ts');
 const moves={
  Explosion:{name:'Explosion',category:'Physical'},
  'Dragon Energy':{name:'Dragon Energy',category:'Special'},
  'Aqua Jet':{name:'Aqua Jet',category:'Physical'},
  Moonblast:{name:'Moonblast',category:'Special'},
 };
 const regidrago={species:'Regidrago',nature:'Modest',item:'Focus Sash',ability:"Dragon's Maw",
  moves:['Explosion','Dragon Energy'],evs:{atk:32,spa:0}};
 const tatsugiri={species:'Tatsugiri-Droopy',nature:'Timid',item:'Tatsugirinite',ability:'Commander',moves:[]};
 const scarf={species:'Archaludon',nature:'Quiet',item:'Choice Scarf',moves:[],evs:{spe:32}};
 const primarina={species:'Primarina',nature:'Bold',item:'Choice Specs',moves:['Aqua Jet','Moonblast'],evs:{atk:0,spa:32}};
 const base=set=>set.species.split('-')[0];
 const report=coherenceAdvisories([regidrago,tatsugiri,scarf,primarina],name=>moves[name],base);
 assert.deepEqual(report.map(r=>r.code),['mixed-attack-special-investment-review','focus-sash-hp-scaling-review',
  'commander-without-dondozo','choice-scarf-speed-threshold-review','mixed-attack-physical-slot-review']);
 assert(!coherenceAdvisories([tatsugiri,{species:'Dondozo',moves:[]}],name=>moves[name],base).length);
 const usage={species:{regidrago:'active'},sets:{regidrago:{nature:{modest:'active'},
  ability:{dragonsmaw:'active'},move:{explosion:'active',dragonenergy:'active'}}}};
 assert.equal(assessSet(regidrago,usage,name=>moves[name]).status,'active');
});
