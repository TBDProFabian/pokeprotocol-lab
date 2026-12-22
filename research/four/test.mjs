import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from '../shadow/shadow.mjs';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {analyzePreview,unitOf,duel} from '../../champions-lab/src/engine/policy/preview.ts';
import {classify} from '../archetype/classify.mjs';
import {holdout} from './panel.mjs';
import {rank,decide} from './select.mjs';

const dex=loadDex();
const scope={trainer:'Reina',...fixture('Reina')};
const info={myTeam:scope.myTeam,oppTeam:fixture('Kaede').myTeam};
test('35 new distinct sixes',()=>{
 assert.equal(new Set(holdout().map(f=>f.features.baseKey)).size,35);
});
test('pinned priority mirror defect',()=>{
 const u=unitOf(dex,{...info.myTeam[0],moves:['Aqua Jet']},false);
 assert(u.tags.has('priority'));
 assert(duel(dex,u,u,new Map())>0);
});
test('lead scores reproduce native route and B uses first pair',()=>{
 const {routes,B}=rank(dex,info);
 for(const u of [.01,.5,.99]){
  const a=analyzePreview(dex,info,u);
  const r=routes.find(r=>r.mega===a.chosenMega&&r.bring.every(i=>a.chosen.includes(i)));
  assert.deepEqual(r.leadScores,a.leadScores);
 }
 assert(routes.some(r=>r.leadScores[0].pair.map(i=>i+1).join('')===B.slice(5,7)&&
  r.bring.every(i=>B.slice(5).includes(i+1))));
});
test('exact rooms reserve decision only in matching scope',()=>{
 const row={trainer:scope.trainer,teamHash:scope.teamHash,fingerprint:classify(info.oppTeam).key};
 const apply=r=>decide('team 1234',info,scope,[r],()=> 'team 3456');
 assert.equal(apply(row),'team 1234');
 assert.equal(apply({...row,trainer:'Kaede'}),'team 3456');
 assert.equal(apply({...row,teamHash:'0'.repeat(64)}),'team 3456');
});
