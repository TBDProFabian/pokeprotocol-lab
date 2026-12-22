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
import {PS} from '../src/engine/vendor.ts';

// Engine normalization omits cosmetic flags. Retain shiny in the Arena payload.
export function importTrialTeam(paste:string){
 const raw=PS.Teams.import(paste);
 const team=importTeam(paste);
 assert(raw && raw.length===team.length);
 return team.map((mon,i)=>raw[i].shiny ? {...mon,shiny:true} : mon);
}
const FORMAT='battle-gen9championsvgc2026regmdots-';
// Session selection is immutable; only registered trainer-specific fixtures may run.
export function selectTrialFixture(name:string|undefined,profile:string|undefined){
 const byTrainer:Record<string,Record<string,string>>={
  'Zhu Li':{current:'commander-20261217',antimeta:'commander-20261221-antimeta',control:'commander-control',competitive:'commander-012'},
  'Zhu Li ZhuLChimera':{current:'chimera-control',control:'chimera-control',competitive:'chimera-012-liquid-voice',exploration:'chimera-012-exploration'}
 };
 assert(name&&Object.hasOwn(byTrainer,name),'Unknown trainer');
 const choices=byTrainer[name],p=profile??'current';
 assert(Object.hasOwn(choices,p),'Unregistered profile for trainer');
 return choices[p];
}

// Adapter-independent guard, also exercised by the offline contract test.
// Arena owns set sequencing; there is no documented set identifier.
// Exact owner pause plus acknowledged stop-new-work plus fresh empty search
// is the drain boundary. Never infer a set from room numbering.
export const CANCEL_NOTICE="|popup|The arena starts nothing new for this bot: it plays what it is playing, and the rest of any best-of set it is in. Once |updatesearch| lists no games it can go offline without losing anything. /search, or logging in again, undoes this.";
export class TrialGuard {
 empty=false; ready=false; logged=false; pendingTeam='';
 private authorized=false;
 private stopNewWork=false;
 private authorizedAt:number|null=null;
 private ownerResumed=false;
 private sawBattle=false;
 private battle:string|null=null;
 private completed=new Map<string,string>();
 private attempts=0;
 private readonly started:number;
 private pauseAt:number|null=null;
 private cancelConfirmed=false;
 private cancelSent=false;
 readonly admissionMs:number;
 constructor(clock=()=>performance.now(),mode:boolean|'consecutive-30'=false){
  this.clock=clock;
  this.started=clock();
  this.admissionMs=mode==='consecutive-30' ? 1800000 : mode ? 300000 : 0;
 }
 private readonly clock:()=>number;
 get terminalCount(){return this.completed.size;}
 get paused(){return this.pauseAt!==null&&(this.authorized||this.clock()-this.pauseAt<45000);}
 get canAuthorizeInitial(){return !this.authorized;}
 get drainRoom(){return this.battle;}
 // A disconnected pregame authorization is not permission to start again.
 get requiresFreshSupervision(){return this.authorized&&!this.battle&&!this.completed.size;}
 get needsCancel(){return this.logged&&this.authorized&&!this.cancelSent&&(this.admissionMs>0?this.stopNewWork||(this.authorizedAt!==null&&this.clock()-this.authorizedAt>=this.admissionMs):(this.battle!==null||this.completed.size>0));}
 get stopping(){return this.stopNewWork;}
 get remaining(){
  if(this.authorizedAt===null)return Math.max(0,this.started+120000-this.clock());
  // The laptop-only extension reserves ten minutes for existing rooms.
  const deadline=this.admissionMs===1800000 ? this.authorizedAt+this.admissionMs+600000 : this.started+900000;
  return Math.max(0,deadline-this.clock());
 }
 get canConnect(){return this.attempts<4&&this.remaining>0;}
 begin(){
  assert(this.canConnect,'Trial deadline or reconnect limit reached');
  assert(!this.requiresFreshSupervision,'Fresh supervised start required before first battle reconnect');
  this.attempts++;
  // Reconnect is drain-only, never a fresh multi-set authorization.
  if(this.authorized)this.stopNewWork=true;
  this.pauseAt=null;this.empty=false;this.ready=false;this.pendingTeam='';this.logged=false;
  this.cancelSent=false;this.cancelConfirmed=false;
 }
 reconnectUploaded(){
  assert(this.logged&&this.authorized&&!this.requiresFreshSupervision&&!this.ready&&this.remaining>0,'Unauthorized reconnect');
  this.ready=true;
 }
 requestedCancel(){
  assert(this.logged&&this.authorized&&!this.cancelSent,'Invalid cancellation request');
  this.stopNewWork=true;this.cancelSent=true;this.cancelConfirmed=false;this.empty=false;
 }
 observe(frame:string){
  frame=frame.replaceAll('\r\n','\n');
  const room=frame.split('\n')[0];
  if(room.startsWith('>battle-')){
   const id=room.slice(1);
   assert(id.startsWith(FORMAT),'Unexpected ladder');
   assert(this.remaining>0,'Trial deadline reached');
   assert(this.logged&&this.ready&&this.authorized,'Battle before authorization on this connection');
   const results=frame.split('\n').filter(line=>/^\|(?:win|tie)(?:\||$)/.test(line));
   assert(results.length<=1||results.every(line=>line===results[0]),'Contradictory terminal result');
   const result=results[0];
   if(this.completed.has(id)){
    assert(!result||result===this.completed.get(id),'Contradictory terminal result');
    return false;
   }
   assert(!this.battle||id===this.battle,'Another Arena battle is active');
   assert(this.battle||!result,'Terminal history for an unadmitted battle');
   if(!this.battle&&!this.completed.size)this.pauseAt=null;
   this.sawBattle=true;this.battle=id;this.empty=false;
   if(result){this.completed.set(id,result);this.battle=null;}
   return true;
  }
  if(room.startsWith('>')||!this.logged)return;
  const lines=frame.split('\n');
  const popups=lines.filter(line=>line.startsWith('|popup|')&&line!==CANCEL_NOTICE);
  const pause=ownerPause(popups.join('\n'));
  if(pause!==undefined){
   if(this.authorized&&pause&&(this.sawBattle||this.ownerResumed))this.stopNewWork=true;
   if(this.authorized&&!pause)this.ownerResumed=true;
   this.pauseAt=pause?this.clock():null;this.empty=false;
  }
  if(lines.includes(CANCEL_NOTICE)){
   assert(this.cancelSent,'Unsolicited cancel confirmation');
   this.cancelConfirmed=true;this.empty=false;
  }
  if(lines.some(line=>line.startsWith('|updatesearch|')))this.empty=false;
  const lastPopup=lines.findLastIndex(line=>line.startsWith('|popup|'));
  const search=lines.flatMap((line,index)=>line.startsWith('|updatesearch|')
   ? [{index,empty:searchIsEmpty(line)}] : []);
  if(search.length)this.empty=search.every(state=>state.index>lastPopup&&state.empty);
 }
 authorizeTeam(){return this.remaining>0&&this.logged&&!!this.pendingTeam&&!this.authorized&&this.paused&&this.empty;}
 uploaded(){assert(this.authorizeTeam());this.pendingTeam='';this.ready=true;this.authorized=true;this.authorizedAt=this.clock();}
 drained(){return this.remaining>0&&this.completed.size>0&&!this.battle&&this.logged&&this.paused&&this.cancelConfirmed&&this.empty;}
}
// Shared message boundary used by the live handler and offline regressions.
export function processTrialMessage(frame:string,handleBlock:(block:string)=>void,guard:TrialGuard){
 for(const block of frame.replaceAll('\r\n','\n').split(/\n(?=>[^\n]+\n)/))handleBlock(block);
 return guard.drained();
}
async function main(){
 const name=process.env.ARENA_BOT_NAME;
 const directory=process.env.ARENA_PRIVATE_SESSION;
 const local=directory?(await import('../../research/shadow/capture.mjs')).openCapture(directory,name):null;
 const token=local?local.token:process.env.ARENA_BOT_TOKEN;
 assert(process.env.ARENA_SUPERVISED==='true','Explicit supervised trial required');
 assert(name&&token?.startsWith('pka_'));
 const profile=process.env.ARENA_TEAM_PROFILE??'current';
 const fixture=selectTrialFixture(name,profile);
 const team=importTrialTeam(fs.readFileSync('../arena/'+fixture+'.txt','utf8'));assert(validateTeam(team).ok);
 for(const s of team){assert.equal(Object.values(s.evs).reduce((a,b)=>a+b,0),66);assert.equal(s.moves.length,4);}
 const packed=packTeam(team),dex=loadDex(),hash=createHash('sha256').update(packed).digest('hex');
 if(!local)fs.mkdirSync('../reports/arena-trial',{recursive:true});
 const mode=process.env.ARENA_TRIAL_MODE??'single-set';
 const extended=mode==='consecutive-30';
 assert(mode==='single-set'||mode==='consecutive'||(extended&&local),'Invalid supervised trial mode');
 const consecutive=mode==='consecutive'||extended;
 const note=o=>{const record={at:new Date().toISOString(),name,hash,profile,fixture,mode,...o};
  if(local){local.note(record);return;}
  console.log(JSON.stringify(record));fs.appendFileSync('../reports/arena-trial/events.jsonl',JSON.stringify(record)+'\n');};
 const guard=new TrialGuard(()=>performance.now(),extended ? 'consecutive-30' : consecutive);let stop=false,attempt=0,lastReason='initial authorization';
 while(!stop&&guard.canConnect){
  guard.begin();attempt++;
  const router=new Router(room=>{const a=makePlayer({type:'heuristic'},dex,hash32(room));
   local?.observe(room,a.player);
   return new Room(room,team,a.assume,a.player,true);});
  const outcome=await new Promise(resolve=>{
   const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
   let failure='',awaiting=false,finished=false,readyAt=0,reminded=false;
   let admissionTimer:ReturnType<typeof setTimeout>|undefined;
   function maybeCancel(){
    if(guard.needsCancel&&ws.readyState===WebSocket.OPEN){ws.send('|/cancelsearch');guard.requestedCancel();note({event:'STOP_NEW_WORK_REQUESTED',instruction:'Owner pause now; finish all remaining rooms of the current set.'});}
   }
   function finish(reason:string){if(finished)return;finished=true;clearInterval(heartbeat);clearTimeout(startup);clearTimeout(deadline);clearTimeout(admissionTimer);try{ws.close(1000)}catch{};const kill=setTimeout(()=>ws.terminate(),2000);ws.once('close',()=>clearTimeout(kill));resolve({reason});}
   const session=new Session({name,token,team:packed,router,drainOnly:!guard.canAuthorizeInitial,drainRoom:guard.drainRoom,supervisedAdmission:true,send:s=>{
    if(s.startsWith('|/utm ')){guard.pendingTeam=s;return;}
    if(s.startsWith('|/trn ')||s.includes('|/choose '))ws.send(s);else throw Error('Unknown outgoing command');
   },note:o=>note({attempt,...o})});
   const startup=setTimeout(()=>finish('startup timeout'),45000);
   let deadline=setTimeout(()=>finish('trial deadline'),guard.remaining);
   const heartbeat=setInterval(()=>{
    if(ws.readyState!==WebSocket.OPEN)return;
    if(awaiting){failure='heartbeat timeout';ws.terminate();return;}
    awaiting=true;ws.ping();maybeCancel();
    if(readyAt&&!reminded&&Date.now()-readyAt>(extended ? guard.admissionMs : 600000)){reminded=true;note({event:'OPERATOR_PAUSE_NOW',instruction:'Pause on account page, drain entire set, then stop only after dashboard confirms no games'});}
    if(guard.drained())finish('owner-paused and drained');
   },30000);
   ws.on('pong',()=>awaiting=false);
   ws.on('message',data=>{
    if(finished)return;
    if(!guard.remaining){finish('trial deadline');return;}
    try{
     const drained=processTrialMessage(String(data),block=>{
      if(block.startsWith('>battle-')){
       if(!guard.observe(block))return;
       maybeCancel();
      }
      if(block.startsWith('>')&&!block.startsWith('>battle-'))return;
      if(block.split('\n').some(line=>line.startsWith('|popup|')&&/reject|illegal|invalid|not legal|earlier regulation/i.test(line)))throw Error('Server rejected team');
      const wasLogged=session.logged;
      session.receive(block);guard.logged=session.logged;
      if(guard.logged&&!guard.canAuthorizeInitial){
       clearTimeout(startup);
       if(!guard.ready){
        ws.send('|/utm '+packed);guard.reconnectUploaded();
        maybeCancel();
        note({event:'reconnect-team-sent',serverAcknowledgement:'unknown'});
       }
      }
      if(!block.startsWith('>')){
       // Ignore any popup preceding authentication, including bundled frames.
       const lines=block.split('\n');
       const authenticated=wasLogged?lines:lines.slice(lines.findLastIndex(line=>line.startsWith('|updateuser|'))+1);
       if(wasLogged||guard.logged)guard.observe(authenticated.join('\n'));
       maybeCancel();
      }
      if(guard.authorizeTeam()){
       ws.send(guard.pendingTeam);guard.uploaded();clearTimeout(startup);clearTimeout(deadline);
       deadline=setTimeout(()=>finish('trial deadline'),guard.remaining);readyAt=Date.now();
       if(consecutive)admissionTimer=setTimeout(()=>maybeCancel(),guard.admissionMs);
       note({event:'SUPERVISED_READY_PAUSED',instruction:consecutive?'Owner may resume while supervising. Pause whenever ready to end. Client requests stop-new-work after '+guard.admissionMs/60000+' minutes. Stay until pause and drain confirmed.':'Owner may resume only while supervising. Pause immediately after the first battle begins; the client will stop new work and play all remaining rooms.'});
      }
     },guard);
     if(drained){finish('owner-paused and drained');return;}
    }catch(e){note({event:'protocol-failure',errorType:e instanceof Error?e.name:'unknown',instruction:'Owner pause now; inspect failed decision before restarting'});failure='protocol failure';ws.terminate();}
   });
   ws.on('error',()=>note({event:'socket-error',attempt}));
   ws.on('close',e=>{if(finished)return;finished=true;clearInterval(heartbeat);clearTimeout(startup);clearTimeout(deadline);clearTimeout(admissionTimer);resolve({reason:failure||'disconnect',code:e});});
  });
  lastReason=outcome.reason;
  note({event:'connection-end',attempt,...outcome});
  if(outcome.reason==='owner-paused and drained'){stop=true;break;}
  if(outcome.code===4001||outcome.reason==='protocol failure'||outcome.reason==='trial deadline'){process.exitCode=1;break;}
  if(guard.requiresFreshSupervision){
   lastReason='pregame disconnect requires fresh supervision';
   note({event:'OPERATOR_PAUSE_NOW',instruction:'Pause on account page and verify no outstanding battle. A fresh supervised dispatch is required; no automatic reconnect.'});
   process.exitCode=1;break;
  }
  if(guard.canConnect)await new Promise(r=>setTimeout(r,Math.min(5000,guard.remaining)));
 }
 if(!stop){process.exitCode=1;note({event:'TRIAL_STOPPED',instruction:'Verify owner pause and check for an outstanding battle.'});}
 const result={terminalCount:guard.terminalCount,ownerPauseAndDrain:stop,attempts:attempt,
  reason:stop?lastReason:!guard.remaining?'trial deadline':attempt===4?'reconnect limit':lastReason,mode,scope:'bounded supervised serial session; no inferred set identity or permanent hosting certification'};
 note(result);
 if(local){local.finish(result);return;}
 fs.writeFileSync('../reports/arena-trial/receipt.json',JSON.stringify(result,null,2));
}
if(process.env.ARENA_RUN_TRIAL==='true')await main();
