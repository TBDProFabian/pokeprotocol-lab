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

const prior=JSON.parse(fs.readFileSync('research/chimera23/field.json'));
const original=fs.readFileSync('arena/chimera-control.txt','utf8').trim().split('\n\n');
const changed=teams.tuned.trim().split('\n\n');
assert.equal(original.length,6);assert.equal(changed.length,6);
const entries={control};
for(let m=1;m<16;m++){
 const paste=original.map((s,i)=>([0,1,4,5].includes(i) && (m&(1<<[0,1,4,5].indexOf(i))))?changed[i]:s).join('\n\n');
 entries['m'+m]={myTeam:importTeam(paste),paste};
}
for(const [name,paste] of Object.entries({...prior.teams,guard:teams.guard}))entries[name]={myTeam:importTeam(paste),paste};
for(const e of Object.values(entries))assert(validateTeam(e.myTeam).ok);
const seen=new Set([...Object.values(panel()).flat(),...holdout()].map(f=>f.features.baseKey));
for(const t of Object.values(entries))seen.add(classify(t.myTeam).baseKey);
const excluded=[],sources=[],field=[];
const extra=JSON.parse(fs.readFileSync('research/eventReplay/extra.json'));
for(const {id,rows,url} of [...prior.pool,...pool,...extra]){
 const paste=rows.map(([mon,item,ability,nature,moves])=>
  mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n');
 const team=importTeam(paste);
 for(const s of team)s.evs=unitOf(dex,s,true).set.evs;
 const validation=validateTeam(team),features=classify(team);
 if(!validation.ok||!features){console.log('QUARANTINE',id,validation);excluded.push(id);continue;}

 const foe={id,team,url,phase:'field',plan:features.plan};
 sources.push(foe);
 if(id>100&&!seen.has(features.baseKey))field.push(foe);
 seen.add(features.baseKey);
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


const totals={games:0,attempts:0},results=[],seeds=new Set();
const all=Object.keys(entries);
function stage(label,n,foes,names,omit=false){
 const score=Object.fromEntries(names.map(k=>[k,0]));
 const rows=[];
 for(let i=0;i<n;i++){
  const f=foes[Math.floor(i/2)%foes.length];
  const seed='kaede-final-23|'+label+'|'+i;
  const token=seedFrom(seed).join(',');
  assert(!seeds.has(token));seeds.add(token);
  const row={id:f.id,plan:f.plan,i};
  for(const name of names){
   const game=play(entries[name],f,{seed,flip:i%2===1},choice=>{
    if(omit){
     const keep=originalOrder(choice).filter(x=>x!==4&&x!==5);
     for(let x=0;x<4;x++)if(!keep.includes(x))keep.push(x);
     choice='team '+keep.map(x=>x+1).join('');
    }
    return {choice};
   },totals);
   if(name==='aa')assert.deepEqual(game,row.control);
   score[name]+=Number(game.win);
   row[name]=game;
  }
  rows.push(row);
 }
 results.push({label,rows,score});
 console.log('RESULT',label,JSON.stringify(score));
 for(const k of names.slice(1)){
  const delta={},plans={};let gains=0,losses=0;
  for(const r of rows){
   const d=Number(r[k].win)-Number(r.control.win);
   delta[r.id]=(delta[r.id]||0)+d;
   plans[r.plan]=(plans[r.plan]||0)+d;
   if(d>0)gains++;if(d<0)losses++;
  }
  const a=Object.values(delta);
  console.log('DIFF',label,k,gains,losses,a.filter(x=>x>0).length,a.filter(x=>x<0).length,JSON.stringify(plans));
 }
 return names.slice().sort((a,b)=>score[b]-score[a]);
}

for(const [key,set] of Object.entries({standard:field.filter(f=>f.id<117),special:field.filter(f=>f.id>=117)})){
 console.log('SHEETS',key,set.map(f=>f.id).join(','));
 if(set.length)stage(key,4*set.length,set,all);
}
for(const {label,rows} of results)for(const id of new Set(rows.map(r=>r.id))){
 console.log('EVENT',label,id,JSON.stringify(Object.fromEntries(all.map(name=>[name,rows.filter(r=>r.id===id&&r[name].win).length]))));
}
console.log('TOTAL',JSON.stringify(totals));
fs.writeFileSync('reports/events.json',JSON.stringify({field,results,totals,entries}));
