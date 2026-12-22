// Public synthetic development experiment. No transport, credentials or ledger writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {unitOf} from '../../champions-lab/src/engine/policy/preview.ts';
import {importTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {hash32} from '../../champions-lab/src/engine/stats.ts';
import {fixture} from '../shadow/shadow.mjs';
import {adapt} from '../adaptive/preview.mjs';
import {audit,tracePlayers} from '../shared/native-evidence.mjs';
import {classify,plans,schema} from './classify.mjs';
import {roles,reorder,select,validate,decide} from './memory.mjs';
import {panel} from './panel.mjs';

process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex(),folds=panel();
assert.deepEqual(Object.values(folds).map(f=>f.length),[22,9,35]);
for(const foe of Object.values(folds).flat()){
 const paste=foe.rows.map(([mon,item,ability,nature,moves])=>
  mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n');
 foe.team=importTeam(paste);
 for(const s of foe.team)s.evs=unitOf(dex,s,true).set.evs;
 assert(validateTeam(foe.team).ok);
 assert.deepEqual(classify(foe.team),foe.features);
}
const scopes=[['Reina','current'],['Reina','antimeta'],['Kaede','current']].map(([trainer,profile])=>
 ({trainer,profile,...fixture(trainer,profile)}));
assert.equal(new Set(scopes.map(s=>s.teamHash)).size,3);

// Resolve the entire schedule before any outcomes. See seed-amendment.md.
const seeds = new Set(), players = new Set(), schedule = new Map();
const coordinate = (scope,foe,i) =>
 ['md-arch-v1',scope.trainer,scope.profile,foe.phase,foe.index,i].join('|');
let repaired = 0;
for (const scope of scopes) {
 for (const foe of Object.values(folds).flat()) {
  const count = foe.phase === 'test' ? 4 : 2;
  for (let i = 0; i < count; i++) {
   const key = coordinate(scope,foe,i);
   let seed = key;
   let retry = 0;
   while (seeds.has(seedFrom(seed).join(','))) {
    assert(retry < 100,'seed retries exhausted');
    seed = key + '|retry|' + (++retry);
   }
   if (retry) repaired++;
   seeds.add(seedFrom(seed).join(','));
   for (const suffix of ['us','them']) {
    const value = hash32(seed + suffix);
    assert(!players.has(value),'player seed collision');
    players.add(value);
   }
   schedule.set(key,{seed,flip:i%2===1});
  }
 }
}
assert.equal(repaired,12);
assert.equal(seeds.size,606);
assert.equal(players.size,1212);
console.log('Schedule verified',seeds.size,players.size,repaired);
function reserve(scope,foe,i) {
 const key = coordinate(scope,foe,i);
 const spec = schedule.get(key);
 assert(schedule.delete(key),'unknown or repeated coordinate');
 return spec;
}
const originalOrder=s=>Array.from(s.slice(5),x=>Number(x)-1);
function play(scope,foe,{seed,flip},policy,totals){
 const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us'));
 const them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
 const side=flip?'p2':'p1',other=flip?'p1':'p2';
 const base=us.player.preview.bind(us.player);
 let original,decision;
 us.player.preview=info=>{
  assert.equal(info.side,side);
  original=base(info);
  assert.equal(new Set(originalOrder(original)).size,4);
  decision=policy(original,info);
  assert.deepEqual(originalOrder(decision.choice).sort(),originalOrder(original).sort());
  return decision.choice;
 };
 const [a,b]=flip?[them,us]:[us,them];
 const trace=tracePlayers([a.player,b.player]);
 const result=playBattle({seed,p1:flip?foe.team:scope.myTeam,p2:flip?scope.myTeam:foe.team,
  players:trace.players,assume:[a.assume,b.assume],maxTurns:180});
 const evidence=audit(result,trace.decisions);
 assert(evidence.valid,JSON.stringify({phase:foe.phase,evidence}));
 assert.equal(result.seed,seed);
 assert.deepEqual(result[side].brought,originalOrder(decision.choice));
 assert.deepEqual(result[side].leads,originalOrder(decision.choice).slice(0,2));
 totals.games++;
 totals.attempts+=evidence.attempts;
 return {original,opponent:result[other].brought,side,win:result.winner===side,...decision};
}
function same(a,b){
 assert.equal(a.original,b.original);
 assert.equal(a.side,b.side);
 assert.deepEqual(a.opponent,b.opponent);
 if(a.choice===b.choice)assert.equal(a.win,b.win);
}
function blocks(scope,phase,totals){
 const rows=[];
 for(const foe of folds[phase])for(let i=0;i<2;i++){
  const spec=reserve(scope,foe,i);
  const wins={};
  let control;
  for(const role of roles){
   const game=play(scope,foe,spec,original=>({choice:reorder(original,role)}),totals);
   if(role==='12')control=game;
   else same(control,game);
   wins[role]=game.win;
  }
  rows.push({trainer:scope.trainer,teamHash:scope.teamHash,source:'synthetic-native-v1',audited:true,
   baseKey:foe.features.baseKey,plan:foe.features.plan,side:control.side,wins});
 }
 return rows;
}
function summarize(rows){
 const count=fn=>rows.filter(fn).length;
 const gains=count(r=>!r.base.win&&r.next.win),losses=count(r=>r.base.win&&!r.next.win);
 return {pairs:rows.length,existingWins:count(r=>r.base.win),experimentalWins:count(r=>r.next.win),
  changed:count(r=>r.base.choice!==r.next.choice),gains,losses,net:gains-losses,
  reasons:Object.fromEntries([...Map.groupBy(rows,r=>r.next.reason)].map(([k,v])=>[k,v.length]))};
}
const out='reports/archetype';
fs.mkdirSync(out,{recursive:true});
const byPlan=(rows,plan)=>rows.filter(r=>r.plan===plan);
for(const scope of scopes){
 const {trainer,profile}=scope;
 const start=performance.now();
 const totals={games:0,attempts:0};
 const fit=blocks(scope,'fit',totals);
 const selected=plans.map(plan=>select(scope,plan,byPlan(fit,plan)));
 console.log(trainer,profile,'fit complete',totals.games);
 const validation=blocks(scope,'validation',totals);
 const model=plans.map((plan,i)=>validate(scope,plan,byPlan(fit,plan),byPlan(validation,plan),selected[i]));
 const frozen=JSON.stringify(model);
 console.log(trainer,profile,'validation complete',totals.games);
 const pairs=[];
 for(const foe of folds.test)for(let i=0;i<4;i++){
  const spec=reserve(scope,foe,i);
  const arms={
   base:(original,info)=>({choice:adapt(original,info,trainer,scope.teamHash,[])}),
   next:(original,info)=>decide(original,info,scope,[],model)
  };
  const pair={features:foe.features};
  for(const arm of (i%2?['next','base']:['base','next']))pair[arm]=play(scope,foe,spec,arms[arm],totals);
  same(pair.base,pair.next);
  assert.equal(pair.base.choice,pair.base.original);
  assert.equal(pair.next.exactReason,'unseen-roster');
  pairs.push(pair);
 }
 assert.equal(JSON.stringify(model),frozen);
 assert.equal(totals.games,652);
 const groups=Object.fromEntries(plans.map(plan=>[plan,summarize(pairs.filter(r=>r.features.plan===plan))]));
 const difficult=Object.fromEntries(Object.keys(folds.test[0].features.difficult).map(k=>
  [k,summarize(pairs.filter(r=>r.features.difficult[k]))]));
 const result={schema,seedAmendment:1,trainer,profile,source:'synthetic-native-v1',totals,
  invalid:0,rejected:0,recovered:0,fallbacks:0,defaults:0,
  evidence:model.map(({sources,...entry})=>entry),holdout:summarize(pairs),groups,difficult,
  elapsedSeconds:Math.round((performance.now()-start)/100)/10};
 fs.writeFileSync(out+'/'+trainer+'-'+profile+'.json',JSON.stringify(result,null,2)+'\n');
 console.log(trainer,profile,JSON.stringify(result.holdout),totals);
}
assert.equal(schedule.size,0);
