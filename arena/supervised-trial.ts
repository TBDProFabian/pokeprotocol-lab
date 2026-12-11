// Bounded supervised arena trial. Never changes the owner's pause setting.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import WebSocket from 'ws';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {Room,Router} from './arena_state_adapter.ts';
import {Session} from './arena_live_client.ts';
import {ownerPause,searchIsEmpty} from './owner-state.mjs';
const FORMAT='battle-gen9championsvgc2026regmdots-';
// Adapter-independent guard, also exercised by the offline contract test.
export class TrialGuard {
 empty=false; ready=false; logged=false; pendingTeam='';
 private authorized=false;
 private battle:string|null=null;
 private terminal=false;
 private attempts=0;
 private readonly started:number;
 private pauseAt:number|null=null;
 constructor(clock=()=>performance.now()){this.clock=clock;this.started=clock();}
 private readonly clock:()=>number;
 get terminalCount(){return Number(this.terminal);}
 get paused(){return this.pauseAt!==null&&this.clock()-this.pauseAt<45000;}
 get canAuthorizeInitial(){return !this.authorized;}
 get drainRoom(){return this.battle&&!this.terminal?this.battle:null;}
 get remaining(){return Math.max(0,this.started+(this.authorized?900000:120000)-this.clock());}
 get canConnect(){return this.attempts<4&&this.remaining>0;}
 begin(){
  assert(this.canConnect,'Trial deadline or reconnect limit reached');
  this.attempts++;
  this.pauseAt=null;this.empty=false;this.ready=false;this.pendingTeam='';this.logged=false;
 }
 observe(frame:string){
  frame=frame.replaceAll('\r\n','\n');
  const room=frame.split('\n')[0];
  if(room.startsWith('>battle-')){
   const id=room.slice(1);
   assert(id.startsWith(FORMAT),'Unexpected ladder');
   if(this.terminal&&id===this.battle)return false;
   assert(this.remaining>0,'Trial deadline reached');
   assert(this.logged&&(this.ready||id===this.drainRoom),'Battle before authorization on this connection');
   assert(!this.battle||id===this.battle,'Trial already admitted a different battle');
   assert(this.battle||!/(?:^|\n)\|(?:win|tie)(?:\||\n|$)/.test(frame),'Terminal history for an unadmitted battle');
   if(!this.battle)this.pauseAt=null;
   this.battle=id;this.empty=false;
   if(/(?:^|\n)\|(?:win|tie)(?:\||\n|$)/.test(frame))this.terminal=true;
   return true;
  }
  if(room.startsWith('>')||!this.logged)return;
  const pause=ownerPause(frame);
  if(pause!==undefined){this.pauseAt=pause?this.clock():null;this.empty=false;}
  const lines=frame.split('\n');
  if(lines.some(line=>line.startsWith('|updatesearch|')))this.empty=false;
  const lastPopup=lines.findLastIndex(line=>line.startsWith('|popup|'));
  const search=lines.flatMap((line,index)=>line.startsWith('|updatesearch|')
   ? [{index,empty:searchIsEmpty(line)}] : []);
  if(search.length)this.empty=search.every(state=>state.index>lastPopup&&state.empty);
 }
 authorizeTeam(){return this.remaining>0&&this.logged&&!!this.pendingTeam&&!this.authorized&&this.paused&&this.empty;}
 uploaded(){assert(this.authorizeTeam());this.pendingTeam='';this.ready=true;this.authorized=true;}
 drained(){return this.remaining>0&&this.terminal&&this.logged&&this.paused&&this.empty;}
}
async function main(){
 const name=process.env.ARENA_BOT_NAME,token=process.env.ARENA_BOT_TOKEN,fixture=process.env.ARENA_TEAM_FIXTURE;
 assert(process.env.ARENA_SUPERVISED==='true','Explicit supervised trial required');
 assert(name&&token?.startsWith('pka_')&&['chimera-control','commander-control'].includes(fixture));
 const team=importTeam(fs.readFileSync('../arena/'+fixture+'.txt','utf8'));assert(validateTeam(team).ok);
 for(const s of team){assert.equal(Object.values(s.evs).reduce((a,b)=>a+b,0),66);assert.equal(s.moves.length,4);}
 const packed=packTeam(team),dex=loadDex(),hash=createHash('sha256').update(packed).digest('hex');
 fs.mkdirSync('../reports/arena-trial',{recursive:true});
 const note=o=>{const record={at:new Date().toISOString(),name,hash,...o};console.log(JSON.stringify(record));fs.appendFileSync('../reports/arena-trial/events.jsonl',JSON.stringify(record)+'\n');};
 const guard=new TrialGuard();let stop=false,attempt=0,lastReason='initial authorization';
 while(!stop&&guard.canConnect){
  guard.begin();attempt++;
  const router=new Router(room=>{const a=makePlayer({type:'heuristic'},dex,hash32(room));return new Room(room,team,a.assume,a.player);});
  const outcome=await new Promise(resolve=>{
   const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
   let failure='',awaiting=false,finished=false,readyAt=0,reminded=false;
   function finish(reason:string){if(finished)return;finished=true;clearInterval(heartbeat);clearTimeout(startup);clearTimeout(deadline);try{ws.close(1000)}catch{};const kill=setTimeout(()=>ws.terminate(),2000);ws.once('close',()=>clearTimeout(kill));resolve({reason});}
   const session=new Session({name,token,team:packed,router,drainOnly:!guard.canAuthorizeInitial,drainRoom:guard.drainRoom,send:s=>{
    if(s.startsWith('|/utm ')){guard.pendingTeam=s;return;}
    if(s.startsWith('|/trn ')||s.includes('|/choose '))ws.send(s);else throw Error('Unknown outgoing command');
   },note:o=>note({attempt,...o})});
   const startup=setTimeout(()=>finish('startup timeout'),45000);
   let deadline=setTimeout(()=>finish('trial deadline'),guard.remaining);
   const heartbeat=setInterval(()=>{
    if(ws.readyState!==WebSocket.OPEN)return;
    if(awaiting){failure='heartbeat timeout';ws.terminate();return;}
    awaiting=true;ws.ping();
    if(readyAt&&!reminded&&Date.now()-readyAt>600000){reminded=true;note({event:'OPERATOR_PAUSE_NOW',instruction:'Pause on account page, drain entire set, then stop only after dashboard confirms no games'});}
    if(guard.drained())finish('owner-paused and drained');
   },30000);
   ws.on('pong',()=>awaiting=false);
   ws.on('message',data=>{
    if(finished)return;
    if(!guard.remaining){finish('trial deadline');return;}
    try{
     const frame=String(data).replaceAll('\r\n','\n');
     // Protocol frames may carry multiple room blocks. Process each in order.
     const blocks=frame.split(/\n(?=>[^\n]+\n)/);
     for(const block of blocks){
      if(block.startsWith('>battle-')&&!guard.observe(block))continue;
      if(block.startsWith('>')&&!block.startsWith('>battle-'))continue;
      if(block.startsWith('|popup|')&&/reject|illegal|invalid|not legal/i.test(block))throw Error('Server rejected team');
      const wasLogged=session.logged;
      session.receive(block);guard.logged=session.logged;
      if(guard.logged&&!guard.canAuthorizeInitial)clearTimeout(startup);
      if(!block.startsWith('>')){
       // Ignore any popup preceding authentication, including bundled frames.
       const lines=block.split('\n');
       const authenticated=wasLogged?lines:lines.slice(lines.findLastIndex(line=>line.startsWith('|updateuser|'))+1);
       if(wasLogged||guard.logged)guard.observe(authenticated.join('\n'));
      }
      if(guard.authorizeTeam()){
       ws.send(guard.pendingTeam);guard.uploaded();clearTimeout(startup);clearTimeout(deadline);
       deadline=setTimeout(()=>finish('trial deadline'),guard.remaining);readyAt=Date.now();
       note({event:'SUPERVISED_READY_PAUSED',instruction:'Owner may resume only while supervising. Pause after the battle begins and allow it to drain.'});
      }
      if(guard.drained()){finish('owner-paused and drained');return;}
     }
    }catch(e){note({event:'protocol-failure',errorType:e instanceof Error?e.name:'unknown',instruction:'Owner pause now; inspect failed decision before restarting'});failure='protocol failure';ws.terminate();}
   });
   ws.on('error',()=>note({event:'socket-error',attempt}));
   ws.on('close',e=>{if(finished)return;finished=true;clearInterval(heartbeat);clearTimeout(startup);clearTimeout(deadline);resolve({reason:failure||'disconnect',code:e});});
  });
  lastReason=outcome.reason;
  note({event:'connection-end',attempt,...outcome});
  if(outcome.reason==='owner-paused and drained'){stop=true;break;}
  if(outcome.code===4001||outcome.reason==='protocol failure'||outcome.reason==='trial deadline'){process.exitCode=1;break;}
  if(guard.canConnect)await new Promise(r=>setTimeout(r,Math.min(5000,guard.remaining)));
 }
 if(!stop){process.exitCode=1;note({event:'TRIAL_STOPPED',instruction:'Verify owner pause and check for an outstanding battle.'});}
 const result={terminalCount:guard.terminalCount,ownerPauseAndDrain:stop,attempts:attempt,
  reason:stop?lastReason:!guard.remaining?'trial deadline':attempt===4?'reconnect limit':lastReason,scope:'supervised trial only; not permanent hosting certification'};
 note(result);fs.writeFileSync('../reports/arena-trial/receipt.json',JSON.stringify(result,null,2));
}
if(process.env.ARENA_RUN_TRIAL==='true')await main();
