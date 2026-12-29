import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fit,recommend,profile,FORMAT,ARMS,similarity} from './advisor.mjs';
const identity={format:FORMAT,teamHash:'a'.repeat(64),fieldDigest:'b'.repeat(64),policies:['c'.repeat(64),'d'.repeat(64)]};
const publicTeam=i=>Array.from({length:6},(_,j)=>({species:j===5?'different'+i:'species'+j,ability:'ability',item:'item'+j,moves:['protect','tailwind','fakeout','attack']}));
function row(i,better=true){return {kind:'exposed-training',seed:'seed'+i,nativeToken:'token'+i,event:'event'+i%3,side:i%2?'p2':'p1',publicProfile:profile(publicTeam(i)),battles:Object.fromEntries(ARMS.map(a=>[a,{win:a==='B'&&better,evidence:{valid:true,attempts:20,rejected:0,recovered:0,defaults:0,fallbacks:0}}]))};}
test('profiles do not use hidden EVs, actual leads or identities',()=>{const a=publicTeam(0),b=structuredClone(a);b[0].evs={hp:32};b[0].name='private nickname';assert.deepEqual(profile(a),profile(b));});
test('retrieves paired evidence from distinct rosters',()=>{const m=fit(Array.from({length:12},(_,i)=>row(i)),identity);const r=recommend(m,identity,profile(publicTeam(99)));assert.equal(r.arm,'B');assert.equal(r.neighbors,12);assert.equal(r.events,3);});
test('abstains with sparse or incompatible evidence',()=>{const m=fit([row(0)],identity);assert.equal(recommend(m,identity,profile(publicTeam(99))).arm,'A');assert.equal(recommend(m,{...identity,teamHash:'x'.repeat(64)},profile(publicTeam(99))).reason,'incompatible version');});
test('rejects duplicate, invalid and held-out evidence',()=>{assert.throws(()=>fit([row(0),row(0)],identity));const bad=row(1);bad.battles.D.evidence.rejected=1;assert.throws(()=>fit([bad],identity));assert.throws(()=>fit([{...row(2),kind:'holdout'}],identity));});
test('does not recommend when no matched improvement',()=>{const m=fit(Array.from({length:12},(_,i)=>row(i,false)),identity);assert.equal(recommend(m,identity,profile(publicTeam(99))).arm,'A');});
