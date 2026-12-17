import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,validateTeam,exportTeam} from '../src/engine/sets.ts';
import {unitOf} from '../src/engine/policy/preview.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {installTiming} from './timing.ts';

const dex=loadDex(),out='../reports/arena/dec17';
fs.mkdirSync(out,{recursive:true});
const events=JSON.parse(fs.readFileSync('../research/dec17/field.json','utf8'));
const extra=JSON.parse(fs.readFileSync('../research/dec17/check.json','utf8'));
const field=[];
for(const e of [...events,...extra]){
 for(const [idx,rows] of e.teams.entries()){
  const team=importTeam(rows.map(([mon,item,ability,nature,moves])=>
   mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n'));
  for(const mon of team)mon.evs=unitOf(dex,mon,true).set.evs;
  const check=validateTeam(team);
  const id=e.url.split('/').pop()+'-'+(idx+1);
  assert(team.length===6&&check.ok,id+' '+JSON.stringify(check));
  field.push({id,team,screen:events.includes(e)});
 }
}
const read=name=>importTeam(fs.readFileSync('../arena/'+name+'.txt','utf8'));
const reina=read('commander-20261217');
const entries={baseline:reina,timing:reina,control:read('chimera-control'),competitive:read('chimera-012-liquid-voice'),exploration:read('chimera-012-exploration')};
for(const id of ['2679-1','2675-1','2646-1','2650-1','2677-1']){
 const candidate=field.find(f=>f.id===id);
 if(candidate){entries[id]=candidate.team;fs.writeFileSync(out+'/'+id+'.txt',exportTeam(candidate.team));}
}
assert.equal(field.length,85);
assert.deepEqual(read('chimera-20261217-candidate'),entries['2679-1']);
const dump=(file,list)=>fs.writeFileSync(out+'/'+file+'.json',JSON.stringify(list.map(([id,sets])=>({id,sets:sets.map(s=>({...s,moves:s.moves.map(m=>dex.getMove(m)!.name)}))}))));
dump('teams',Object.entries(entries));
dump('opponents',field.map(x=>[x.id,x.team]));
const records=[];
const ranked=[];
for(const stage of ['screen','check']){
const pool=field.filter(f=>stage==='screen'?f.screen&&!f.id.endsWith('-1'):!f.screen);
const subset=stage==='screen'?Object.entries(entries):Object.entries(entries).filter(([k])=>['baseline','timing','control',ranked[0].name].includes(k));
for(const [name,team] of subset){
 assert(validateTeam(team).ok,name);
 const leads={},byEvent={};
 let wins=0,invalid=0,other=0;
 for(const foe of pool)for(const flip of [false,true]){
  const seed='md-dec17-'+foe.id+'-'+Number(flip);
  const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us'));
  const them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
  let audit;
  if(name==='timing')installTiming(us.player,dex,x=>audit=x);
  const [a,b]=flip?[them,us]:[us,them];
  const r=playBattle({seed,keepLog:true,p1:flip?foe.team:team,p2:flip?team:foe.team,players:[a.player,b.player],assume:[a.assume,b.assume]});
  const side=flip?'p2':'p1',own=r[side],win=r.winner===side;
  const lead=own.leads.map(i=>team[i].species).sort().join('/');
  const key=foe.id.split('-')[0];
  byEvent[key]=(byEvent[key]||0)+Number(win);
  leads[lead]=(leads[lead]||0)+1;
  wins+=Number(win);other+=Number(!r.winner);invalid+=r.p1.stats.invalid+r.p2.stats.invalid;
  if(name==='timing'){
   const base=records.find(x=>x.name==='baseline'&&x.seed===seed);
   assert.deepEqual([...own.brought].sort(),[...base.brought].sort());
   if(audit)assert(audit.scores.length===6&&audit.scores.every(s=>Number.isFinite(s.score)));
  }
  let turn=0,activation=null;
  for(const line of r.log){
   if(line.startsWith('|turn|'))turn=Number(line.split('|')[2]);
   if(line.startsWith('|-activate|'+side)&&line.includes('ability: Commander')&&activation===null)activation=turn;
  }
  records.push({stage,activation,name,seed,side,lead,brought:own.brought,win,ended:r.endedBy,turns:r.turns,audit});
 }
 const rows=records.filter(x=>x.name===name&&x.stage===stage);
 const activations=rows.reduce((a,r)=>{const k=r.activation===null?'none':r.activation===0?'opening':'later';a[k]=(a[k]||0)+1;return a},{});
 const changed=rows.filter(r=>r.audit&&r.audit.original!==r.audit.selected).length;
 const result={changed,stage,name,wins,n:pool.length*2,other,invalid,byEvent,activations,leads};
 console.log('SCREEN '+JSON.stringify(result));
 if(stage==='screen'&&!['baseline','timing','control'].includes(name)&&!invalid)ranked.push(result);
 fs.writeFileSync(out+'/games.json',JSON.stringify(records));
}
ranked.sort((a,b)=>b.wins-a.wins||a.name.localeCompare(b.name));
 assert(ranked.length>0);
}
for(const name of ['baseline','timing','control',ranked[0].name]){
 const other=name==='timing'?'baseline':'control';
 if(name===other||name==='baseline')continue;
 const paired=records.filter(x=>x.name===name&&x.stage==='check').map(x=>Number(x.win)-Number(records.find(y=>y.seed===x.seed&&y.name===other).win));
 console.log('PAIRED '+JSON.stringify({name,gain:paired.filter(d=>d>0).length,loss:paired.filter(d=>d<0).length}));
}
