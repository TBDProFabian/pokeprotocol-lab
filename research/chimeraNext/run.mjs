// Public tournament replication. No transport, credentials or ledger writes.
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
import {holdout} from '../four/panel.mjs';
import {decide,rank} from '../four/select.mjs';
import {createHash} from 'node:crypto';

assert.equal(JSON.parse(fs.readFileSync('reports/md/migration-certification.json')).passed,true);
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';

import {panel} from '../archetype/panel.mjs';
const dex=loadDex();
const {teams,pool}=JSON.parse(fs.readFileSync('research/chimeraNext/field.json'));
const control=fixture('Kaede');
assert.equal(control.teamHash,'23b4147a6b26715c565d6e53fc64ec57edb0541d70e034b1a4ac1da812a19b80');
const entries={control,...Object.fromEntries(Object.entries(teams).map(([k,p])=>[k,{myTeam:importTeam(p)}]))};
for(const [name,s] of Object.entries(entries)){
 const v=validateTeam(s.myTeam);assert(v.ok,name+JSON.stringify(v));
}
const seen=new Set([...Object.values(panel()).flat(),...holdout()].map(f=>f.features.baseKey));
for(const t of Object.values(entries))seen.add(classify(t.myTeam).baseKey);
import {rank as ablate} from './ablate.mjs';
const prior=JSON.parse(fs.readFileSync('research/chimera23/field.json'));
const canonical=rows=>rows.map(([m])=>m.split('-')[0]).sort().join('|');
const previous=new Set(prior.pool.map(t=>canonical(t.rows)));
const foes=[],excluded=[];
for(const {id,rows,url} of pool.sort((a,b)=>b.id-a.id)){
 const paste=rows.map(([mon,item,ability,nature,moves])=>
  mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n');
 const team=importTeam(paste);
 for(const s of team)s.evs=unitOf(dex,s,true).set.evs;
 const validation=validateTeam(team),features=classify(team);
 if(!validation.ok||!features){console.log('QUARANTINE',id,validation);excluded.push(id);continue;}
 if(previous.has(canonical(rows))||seen.has(features.baseKey)){excluded.push(id);continue}
 seen.add(features.baseKey);
 foes.push({id,phase:'test',team,url});
}
console.log('Exclusions',excluded);
assert(foes.some(x=>x.phase==='test'));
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

const results=[],totals={games:0,attempts:0},seeds=new Set();
for(const foe of foes)for(let i=0;i<4;i++){
 const spec={seed:'chimeraNext|'+foe.id+'|'+i,flip:!!(i%2)};
 const k=seedFrom(spec.seed).join(',');assert(!seeds.has(k));seeds.add(k);
 const row={id:foe.id,phase:foe.phase,i};
 for(const [name,scope] of Object.entries(entries)){
  const a=play(scope,foe,spec,original=>({choice:original}),totals);
  const c=play(scope,foe,spec,(_,info)=>({choice:rank(dex,info).C}),totals);
  same(a,c);
  const d=play(scope,foe,spec,(_,info)=>({choice:ablate(dex,info).C}),totals);
  same(a,d);same(c,d);
  row[name]={A:a,C:c,D:d};
 }
 results.push(row);
 console.log('PAIR',foe.id,i,...Object.keys(entries).flatMap(n=>['A','C','D'].map(a=>[Number(row[n][a].win),row[n][a].choice.slice(5),row[n][a].opponent.join('')].join('/'))));
}
assert.equal(totals.games,foes.length*36);
for(const phase of ['test']){
 const rows=results.filter(x=>x.phase===phase);
 for(const name of Object.keys(entries))for(const arm of ['A','C','D']){
 const wins=rows.filter(x=>x[name][arm].win).length;
 const paired=rows.map(x=>Number(x[name][arm].win)-Number(x.control[arm].win));
 console.log('SCORE',phase,name,arm,wins,rows.length,'gain/loss',paired.filter(x=>x>0).length,paired.filter(x=>x<0).length);
 }
 for(const id of new Set(rows.map(x=>x.id))) console.log('ROSTER',id,...Object.keys(entries).flatMap(name=>['A','C','D'].map(arm=>rows.filter(x=>x.id===id&&x[name][arm].win).length)));
}
console.log('TOTAL',totals);
fs.writeFileSync('reports/chimeraNext.json',JSON.stringify({foes,entries,results,totals,excluded}));
