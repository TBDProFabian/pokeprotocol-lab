import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fingerprint} from './roster.mjs';

function readFixture(fixture){
 return readFileSync(new URL(fixture+'.txt',import.meta.url),'utf8').trim().split(/\n\s*\n/).map(block=>{
  const [species,item] = block.split('\n')[0].trim().split(' @ ');
  return {species,item,ability:block.match(/Ability: (.+)/)[1],moves:Array.from(block.matchAll(/^- (.+)/gm),m=>m[1].trim())};
 });
}
for (const fixture of ['commander-control','chimera-control']) {
 const team = readFixture(fixture);
 test(fixture,()=>{
  const key=fingerprint(team);
  assert.match(key,/^ots-v1:[a-f0-9]{64}$/);
  const changed=team.toReversed().map(s=>({...s,name:'Private',evs:{hp:32},shiny:true,moves:s.moves.toReversed()}));
  assert.equal(fingerprint(changed),key);
  changed[0].item='';
  assert(fingerprint(changed));
  assert.notEqual(fingerprint(changed),key);
  assert.equal(fingerprint(team.slice(1)),undefined);
  assert.equal(fingerprint(),undefined);
  changed[0].species='Unknown';
  assert.equal(fingerprint(changed),undefined);
 });
}

// Exercise the actual adapter preview and terminal paths without loading a simulator.
// The synthetic showteam decoder accepts JSON here. Native packing is covered by the pilot.
test('terminal binds only the requested side’s opponent sheet', async ()=>{
 const {registerHooks}=await import('node:module');
 const stubs={
  '../src/engine/vendor.ts':'export const PS={}',
  '../src/engine/pins.ts':'export const FORMAT_ID=""',
  '../src/engine/sets.ts':'export const unpackTeam=JSON.parse',
  '../src/engine/policy/actions.ts':'export const jointActions=null,encodeJoint=null'
 };
 const hooks=registerHooks({resolve(specifier,context,next){
  if(Object.hasOwn(stubs,specifier))return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stubs[specifier])};
  if(specifier==='../../arena/roster.mjs')return next('./roster.mjs',context);
  return next(specifier,context);
 }});
 const {Room}=await import('./state-adapter.ts');
 hooks.deregister();
 const room=new Room('synthetic',[],null,{preview:()=> 'team 1234'});
 const sheet=readFixture('commander-control');
 room.ingest('|showteam|p1|'+JSON.stringify(sheet.map(s=>({...s,name:'PrivateNickname'}))));
 room.ingest('|showteam|p2|'+JSON.stringify(readFixture('chimera-control')));
 assert.equal(room.publicBattleObservation().rosterFingerprint,undefined);
 room.ingest('|request|'+JSON.stringify({rqid:1,teamPreview:true,side:{id:'p2'}}));
 room.decide();
 room.ingest('|win|PrivateWinner');
 const summary=room.publicBattleObservation();
 assert.equal(summary.rosterFingerprint,fingerprint(sheet));
 assert(!JSON.stringify(summary).includes('Private'));
 room.sheets.delete('p1');
 assert.equal(room.publicBattleObservation().rosterFingerprint,undefined);
});

test('form, move and ability changes affect the digest',()=>{
 const team=readFixture('commander-control');
 const key=fingerprint(team);
 for(const patch of [{species:'Tatsugiri-Stretchy'},{ability:'Storm Drain'},
                     {moves:['Surf',...team[1].moves.slice(1)]}]){
  const changed=team.with(1,{...team[1],...patch});
  assert(fingerprint(changed),JSON.stringify(patch));
  assert.notEqual(fingerprint(changed),key);
 }
});
