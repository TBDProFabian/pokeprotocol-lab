import {test} from 'node:test';
import assert from 'node:assert/strict';
import {audit,tracePlayers} from './native-evidence.mjs';

const player={preview:()=> 'team 1234',choose:()=> 'move 1, move 2'};
const {players,decisions}=tracePlayers([player,player]);
for(const p of players)p.preview({});
for(const p of players)p.choose({turn:1,request:{}});
const events=decisions.map(d=>({...d,kind:'accepted',accepted:true,recovered:false}));
const evidence={schema:'pokeprotocol.native-choices.v1',termination:'win',selectionVerified:true,events};
const side={stats:{invalid:0}};
const result={p1:side,p2:side,winner:'p1',endedBy:'win',evidence};

test('complete clean evidence',()=>assert.equal(audit(result,decisions).valid,true));
test('rejected then accepted with both final counters zero',()=>{
 const bad={...events[2],choice:'move 9',kind:'rejected',accepted:false};
 const retry={...events[2],recovered:true};
 const trace=[...events.slice(0,2),bad,retry,events[3]];
 const report=audit({...result,evidence:{...evidence,events:trace}},trace);
 assert.equal(report.attempts,5);
 assert.equal(report.rejected,1);
 assert.equal(report.recovered,1);
 assert.equal(report.valid,false);
 assert.equal(audit({...result,evidence:{...evidence,events:events.with(2,retry)}},decisions).valid,false);
});
test('missing, shortened, wrong selection, default and fallback traces fail',()=>{
 for(const e of [undefined,{}, {...evidence,events:events.slice(0,-1)}, {...evidence,selectionVerified:false},
  ...['default','fallback'].map(kind=>({...evidence,events:events.with(2,{...events[2],kind})}))]){
  assert.equal(audit({...result,evidence:e},decisions).valid,false);
 }
});
