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
import {audit,tracePlayers} from '../shared/native-evidence.mjs';
import {classify} from '../archetype/classify.mjs';
import {holdout} from './panel.mjs';
import {decide,rank} from './select.mjs';
import {createHash} from 'node:crypto';

assert.equal(JSON.parse(fs.readFileSync('reports/md/migration-certification.json')).passed,true);
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex(),folds={test:holdout()};
assert.deepEqual(Object.values(folds).map(f=>f.length),[35]);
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
 ['md-four-96',scope.trainer,scope.profile,foe.phase,foe.index,i].join('|');
let repaired = 0;
for (const scope of scopes) {
 for (const foe of Object.values(folds).flat()) {
  const count = 2;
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

assert.equal(seeds.size,210);
assert.equal(players.size,420);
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
  assert.match(decision.choice,/^team [1-6]{4}$/);
  assert.equal(new Set(originalOrder(decision.choice)).size,4);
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
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const manifest={teams:scopes.map(s=>s.teamHash),panel:folds.test.map(f=>f.features.baseKey),
 schedule:[...schedule],repaired};
const root='research/four/';
if(process.argv.includes('--freeze')){
 fs.writeFileSync(root+'manifest.json',JSON.stringify(manifest,null,1)+'\n',{flag:'wx'});
 process.exit(0);
}
assert.deepEqual(manifest,JSON.parse(fs.readFileSync(root+'manifest.json')));
const shard=Number(process.argv[2]);
assert([0,1,2].includes(shard));
const dir='reports/four';
fs.mkdirSync(dir,{recursive:true});
const scope=scopes[shard];
for(const s of scopes)for(const foe of folds.test){
 const specs=[0,1].map(i=>reserve(s,foe,i));
 if(s!==scope)continue;
 const path=dir+'/'+shard+'-'+foe.index+'.json';
 const key=digest([manifest,shard,foe.index,...['run.mjs','select.mjs','panel.mjs'].map(f=>fs.readFileSync(root+f,'utf8'))]);
 if(fs.existsSync(path)){
  const {body,checksum}=JSON.parse(fs.readFileSync(path));
  assert.equal(body.key,key);
  assert.equal(checksum,digest(body));
  continue;
 }
 const totals={games:0,attempts:0},rows=[];
 let ranking;
 for(const spec of specs){
  const row={};
  for(const arm of ['A','B','C']){
   row[arm]=play(scope,foe,spec,(original,info)=>{
    ranking??=rank(dex,info);
    const choice=arm==='A'?original:decide(original,info,scope,[],()=>ranking[arm]);
    return {choice,omitted:ranking.omitted(choice)};
   },totals);
   for(const other of Object.values(row))same(other,row[arm]);
  }
  rows.push(row);
 }
 assert.equal(totals.games,6);
 const body={key,shard,index:foe.index,totals,rows};
 fs.writeFileSync(path+'.tmp',JSON.stringify({body,checksum:digest(body)})+'\n');
 fs.renameSync(path+'.tmp',path);
}
assert.equal(schedule.size,0);
