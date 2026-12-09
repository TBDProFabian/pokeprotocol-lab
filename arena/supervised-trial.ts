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
 first=true; seenBattle=false; empty=false; ready=false;
 rooms=new Set<string>(); terminals=new Set<string>(); pendingTeam=''; sent=false; logged=false;
 private pauseAt:number|null=null;
 constructor(clock=()=>performance.now()){this.clock=clock;}
 private readonly clock:()=>number;
 get terminalCount(){return this.terminals.size;}
 get paused(){return this.pauseAt!==null&&this.clock()-this.pauseAt<45000;}
 begin(){this.pauseAt=null;this.empty=false;this.ready=false;this.pendingTeam='';this.sent=false;this.logged=false;}
 observe(frame:string){
  const room=frame.split('\n')[0];
  if(room.startsWith('>battle-')){
   const id=room.slice(1);
   assert(id.startsWith(FORMAT),'Unexpected ladder');
   assert(this.ready,'Battle before this connection confirmed owner pause and sent team');
   if(this.terminals.has(id))return false;
   this.pauseAt=null;this.empty=false;this.seenBattle=true;
   if(/(?:^|\n)\|(?:win|tie)(?:\||\n|$)/.test(frame)){this.rooms.delete(id);this.terminals.add(id);}
   else this.rooms.add(id);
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
 authorizeTeam(){return this.logged&&!!this.pendingTeam&&!this.sent&&this.paused;}
 uploaded(){assert(this.authorizeTeam());this.sent=true;this.pendingTeam='';this.ready=true;this.first=false;}
 drained(){return this.seenBattle&&this.terminalCount>0&&this.paused&&this.empty&&this.rooms.size===0;}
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
 const guard=new TrialGuard();let stop=false,attempt=0;
 const started=Date.now();
 while(!stop){
  guard.begin();attempt++;
  const router=new Router(room=>{const a=makePlayer({type:'heuristic'},dex,hash32(room));return new Room(room,team,a.assume,a.player);});
  const outcome=await new Promise(resolve=>{
   const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
   let failure='',awaiting=false,finished=false,readyAt=0,reminded=false;
   function finish(reason:string){if(finished)return;finished=true;clearInterval(heartbeat);clearTimeout(startup);try{ws.close(1000)}catch{};const kill=setTimeout(()=>ws.terminate(),2000);ws.once('close',()=>clearTimeout(kill));resolve({reason});}
   const session=new Session({name,token,team:packed,router,send:s=>{
    if(s.startsWith('|/utm ')){guard.pendingTeam=s;return;}
    if(s.startsWith('|/trn ')||s.includes('|/choose '))ws.send(s);else throw Error('Unknown outgoing command');
   },note:o=>note({attempt,...o})});
   const startup=setTimeout(()=>{failure='startup timeout';ws.terminate();},45000);
   const heartbeat=setInterval(()=>{
    if(ws.readyState!==WebSocket.OPEN)return;
    if(awaiting){failure='heartbeat timeout';ws.terminate();return;}
    awaiting=true;ws.ping();
    if(readyAt&&!reminded&&Date.now()-readyAt>600000){reminded=true;note({event:'OPERATOR_PAUSE_NOW',instruction:'Pause on account page, drain entire set, then stop only after dashboard confirms no games'});}
    if(guard.drained())finish('owner-paused and drained');
    if(!guard.seenBattle&&guard.paused&&guard.empty&&readyAt&&Date.now()-readyAt>900000)finish('paused idle window complete');
   },30000);
   ws.on('pong',()=>awaiting=false);
   ws.on('message',data=>{
    if(finished)return;
    try{
     const frame=String(data);
     // Protocol frames may carry multiple room blocks. Process each in order.
     const blocks=frame.split(/\n(?=>[^\n]+\n)/);
     for(const block of blocks){
      if(block.startsWith('>battle-')&&!guard.observe(block))continue;
      if(block.startsWith('>')&&!block.startsWith('>battle-'))continue;
      if(block.startsWith('|popup|')&&/reject|illegal|invalid|not legal/i.test(block))throw Error('Server rejected team');
      const wasLogged=session.logged;
      session.receive(block);guard.logged=session.logged;
      if(!block.startsWith('>')){
       // Ignore any popup preceding authentication, including bundled frames.
       const lines=block.split('\n');
       const authenticated=wasLogged?lines:lines.slice(lines.findLastIndex(line=>line.startsWith('|updateuser|'))+1);
       if(wasLogged||guard.logged)guard.observe(authenticated.join('\n'));
      }
      if(guard.authorizeTeam()){
       ws.send(guard.pendingTeam);guard.uploaded();clearTimeout(startup);readyAt=Date.now();
       note({event:attempt===1?'SUPERVISED_READY_PAUSED':'RECONNECTED_TEAM_SENT',instruction:attempt===1?'Owner may resume ONLY while supervising this trial; pause after first battle begins and allow whole set to drain':'Do not resume again while draining'});
      }
      if(guard.drained()){finish('owner-paused and drained');return;}
     }
    }catch(e){note({event:'protocol-failure',errorType:e instanceof Error?e.name:'unknown',instruction:'Owner pause now; inspect failed decision before restarting'});failure='protocol failure';ws.terminate();}
   });
   ws.on('error',()=>note({event:'socket-error',attempt}));
   ws.on('close',e=>{if(finished)return;finished=true;clearInterval(heartbeat);clearTimeout(startup);resolve({reason:failure||'disconnect',code:e});});
  });
  note({event:'connection-end',attempt,...outcome});
  if(outcome.reason==='owner-paused and drained'||outcome.reason==='paused idle window complete'){stop=true;break;}
  if(outcome.code===4001||outcome.reason==='protocol failure'||outcome.reason==='startup timeout'){process.exitCode=1;break;}
  if(guard.first&&Date.now()-started>120000){process.exitCode=1;break;}
  // Real protocol supplies full history and pending request after reconnection.
  await new Promise(r=>setTimeout(r,5000));
 }
 const result={terminalCount:guard.terminalCount,ownerPauseAndDrain:guard.drained(),scope:'supervised trial only; not permanent hosting certification'};
 note(result);fs.writeFileSync('../reports/arena-trial/receipt.json',JSON.stringify(result,null,2));
}
if(process.env.ARENA_RUN_TRIAL==='true')await main();
