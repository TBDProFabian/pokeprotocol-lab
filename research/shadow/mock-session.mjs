// Synthetic process only. No real transport is imported by the supervised trial.
import {registerHooks} from 'node:module';
import {EventEmitter} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {FORMAT_ID} from '../../champions-lab/src/engine/pins.ts';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,packTeam} from '../../champions-lab/src/engine/sets.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {hash32} from '../../champions-lab/src/engine/stats.ts';
import {Room} from '../../champions-lab/scripts/arena_state_adapter.ts';
import {OWNER_PAUSE_NOTICE} from '../../arena/owner-state.mjs';
import {fixture} from './shadow.mjs';

const trainer=process.env.ARENA_BOT_NAME==='Zhu Li'?'Reina':'Kaede';
const dex=loadDex(),us=fixture(trainer,process.env.ARENA_TEAM_PROFILE??'current').myTeam;
const foe=importTeam(fs.readFileSync('../arena/'+(trainer==='Reina'?'chimera':'commander')+'-control.txt','utf8'));
const empty='|updatesearch|{"games":{}}';
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
const ots=t=>packTeam(t.map(s=>({...s,evs:zero})));
let count=0,finished=false;
class Mock extends EventEmitter {
 static OPEN=1;
 readyState=1;
 sent=[];
 constructor(){
  super();
  setImmediate(()=>this.run());
 }
 send(line){this.sent.push(line);}
 receive(frame){this.emit('message',frame);}
 close(){this.readyState=3;setImmediate(()=>this.emit('close',1000));}
 terminate(){throw Error('unexpected termination');}
 run(){
  this.receive('|challstr|1|fixture');
  assert.equal(this.sent.shift(),'|/trn '+process.env.ARENA_BOT_NAME+',0,pka_synthetic');
  this.receive('|updateuser| '+process.env.ARENA_BOT_NAME+'|1|1|{}');
  this.receive(OWNER_PAUSE_NOTICE);
  assert.equal(this.sent.length,0);
  this.receive(empty);
  assert.equal(this.sent.shift(),'|/utm '+packTeam(us));
  this.receive('|popup|This bot can play again.');
  const side=trainer==='Reina'?'p1':'p2',other=side==='p1'?'p2':'p1';
  const teams={[side]:us,[other]:foe};
  const id='battle-gen9championsvgc2026regmdots-'+(side==='p1'?700:701);
  const battle=new PS.Battle({formatid:FORMAT_ID,seed:[33,41,56,78]});
  for(const sid of ['p1','p2'])battle.setPlayer(sid,{name:sid===side?process.env.ARENA_BOT_NAME:'PrivateOpponent',team:teams[sid]});
  const agent=makePlayer({type:'heuristic'},dex,hash32(id));
  const expected=new Room(id,us,agent.assume,agent.player,true);
  const opponent=makePlayer({type:'heuristic'},dex,800);
  const feed=lines=>{
   for(const line of lines)expected.ingest(line);
   this.receive('>'+id+'\n'+lines.join('\n'));
  };
  feed(['|init|battle',...['p1','p2'].map(s=>'|showteam|'+s+'|'+ots(teams[s]))]);
  if(process.env.ARENA_TRIAL_MODE==='single-set')assert.equal(this.sent.shift(),'|/cancelsearch');
  let cursor=0;
  const flush=()=>{
   const publicLines=[];
   while(cursor<battle.log.length){
    let line=battle.log[cursor++];
    if(line.startsWith('|split|')){
     const own=battle.log[cursor++],pub=battle.log[cursor++];
     line=line.split('|')[2]===side?own:pub;
    }
    if(line)publicLines.push(line);
   }
   if(publicLines.length)feed(publicLines);
  };
  for(let i=0;i<500&&!battle.ended;i++){
   for(const sid of [side,other]){
    flush();
    const s=battle.getSide(sid),req=s.activeRequest;
    if(battle.ended||!req||req.wait||s.isChoiceDone())continue;
    let choice;
    if(sid===side){
     feed(['|request|'+JSON.stringify({...req,rqid:++count,privateField:'NeverCapture'})]);
     const wire=this.sent.shift();
     assert.equal(wire,expected.decide(),'outgoing decision differs from certified baseline');
     choice=wire.split('|')[1].slice('/choose '.length);
    }else choice=req.teamPreview?opponent.player.preview({side:other,myTeam:foe,oppTeam:us.map(s=>({...s,evs:zero}))})
      :opponent.player.choose(buildView(battle,other,opponent.assume));
    assert(battle.choose(sid,choice),'native rejection');
   }
  }
  flush();
  assert(battle.ended&&expected.ended&&count>1);
  this.receive(OWNER_PAUSE_NOTICE);
  if(['consecutive','consecutive-30'].includes(process.env.ARENA_TRIAL_MODE))assert.equal(this.sent.shift(),'|/cancelsearch');
  this.receive(empty);
  assert.equal(this.readyState,1);
  this.receive(cancel);
  assert.equal(this.readyState,1);
  this.receive(empty);
  assert.equal(this.readyState,3);
  assert.equal(this.sent.length,0);
  finished=true;
 }
}
globalThis.syntheticTransport=Mock;
registerHooks({resolve(specifier,context,next){
 if(specifier==='ws')return {url:'data:text/javascript,export default globalThis.syntheticTransport',shortCircuit:true};
 return next(specifier,context);
}});
assert.equal((await import('ws')).default,Mock);
const cancel="|popup|The arena starts nothing new for this bot: it plays what it is playing, and the rest of any best-of set it is in. Once |updatesearch| lists no games it can go offline without losing anything. /search, or logging in again, undoes this.";
await import('../../champions-lab/scripts/arena_supervised_trial.ts');
assert(finished);
