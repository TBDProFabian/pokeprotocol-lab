import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'intelligence-012-'));
try {
 for(const [file,from] of [['policy.mjs','intelligence-012'],['core.mjs','persistent-evolution']])
  fs.copyFileSync(new URL('../research/md/'+from+'/'+file,import.meta.url),path.join(dir,file));
 const {applyEdits,cannotCatch,matchupKey,contextualProposal}=await import(pathToFileURL(path.join(dir,'policy.mjs')));
 test('matchup identity binds ordered sides, seed, policy and engine',()=>{
  const x={engine:'x',p1:[1],p2:[2],p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'one',keepLog:true};
  assert.equal(matchupKey(x),matchupKey({...x,alias:'free'}));
  for(const other of [{engine:'Y'},{seed:'two'},{p1:[2],p2:[1]},{p2Player:{type:'other'}},{keepLog:false}])
   assert.notEqual(matchupKey(x),matchupKey({...x,...other}));
 });
 test('coordinated edits preserve existing slots and cannot silently apply stale selectors',()=>{
  const incumbent=[{species:'X',moves:['Old','Shared'],item:'Old item',nature:'Old nature'}];
  assert.deepEqual(applyEdits(incumbent,{X:{moves:{Old:'New'},item:'New item',nature:'New nature',evs:{hp:32}}}),
   [{species:'X',moves:['New','Shared'],item:'New item',nature:'New nature',evs:{hp:32}}]);
  assert.throws(()=>applyEdits(incumbent,{X:{moves:{Unknown:'New'}}}));
  assert.throws(()=>applyEdits(incumbent,{Y:{item:'New item'}}));
 });
 test('a possible tie remains eligible and strictly unreachable candidates stop',()=>{
  assert.equal(cannotCatch(3,5,2),false);
  assert.equal(cannotCatch(2.5,5,2),true);
 });
 test('context prioritizes a compatible whole gene while leaving legality authoritative',()=>{
  const member={species:'X',moves:['A'],item:'Other'}, partner={species:'Y',moves:['B'],ability:'Grassy Surge'};
  const gene={...member,item:'Grassy Seed'};
  const lookup=()=>({category:'Status'});
  assert.equal(contextualProposal([member,partner],[gene],lookup,()=>false),null);
  assert.deepEqual(contextualProposal([member,partner],[gene],lookup,()=>true)?.sets[0],gene);
 });
} finally {
 fs.rmSync(dir,{recursive:true,force:true});
}
