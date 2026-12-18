// Arena transport for the certified offline adapter. No autonomous rated activation.
// The owner must keep the account paused until READY and resume it from the account page.
// Protocol: https://vgc.bot/llms.txt (M-D OTS). No /search or challenge.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {ownerPause} from './owner-state.mjs';
import {Room,Router} from './arena_state_adapter.ts';
const format='gen9championsvgc2026regmdots';
const normalize=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
export class Session {
 name:string; token:string; team:string; router:any; send:any; note:any;
 logged=false; paused=false; ready=false; rejected=false; fatal=false;
 private drainOnly:boolean;
 private supervisedAdmission:boolean;
 private drainRoom:string|null;
 private activeRoom:string|null=null;
 private terminalRooms=new Set<string>();
 constructor({name,token,team,router,send,note,drainOnly=false,drainRoom=null,supervisedAdmission=false}){
  Object.assign(this,{name,token,team,router,send,note});
  this.drainOnly=drainOnly;this.drainRoom=drainRoom;this.supervisedAdmission=supervisedAdmission;
 }
 receive(frame:string){
  if(frame.startsWith('>')){
   const room=frame.split('\n')[0].slice(1);
   assert(room.startsWith('battle-'+format+'-'),'Unexpected ladder');
   assert(this.logged&&(this.supervisedAdmission||(this.drainOnly?room===this.drainRoom:this.ready)),'Battle before confirmed authorization');
   if(this.terminalRooms.has(room))return;
   // Supervised caller must admit the frame through its persistent TrialGuard first.
   assert(!this.activeRoom||this.activeRoom===room,'Another Arena battle is active');
   this.activeRoom=room;
   this.paused=false;
   let commands:string[];
   try{commands=this.router.feed(frame);}
   catch(e){
    // Never log raw websocket frames, tokens, private requests or unchecked error messages.
    const state=this.router.rooms?.get(room)?.publicDecision();
    const location=e instanceof Error?e.stack?.split('\n').map(line=>line.match(/(?:arena_state_adapter|arena_live_client|arena_supervised_trial|actions|heuristic)\.ts:\d+:\d+/)?.[0]).find(Boolean):undefined;
    const known=['Own request not matched to team','Active order differs from native request','Active position not confirmed','Missing or ambiguous opponent state','Policy choice outside enumerated legal choices','Switch cannot be matched to OTS','Missing sheet for switch','Complete OTS required'];
    const assertion=e instanceof Error&&known.includes(e.message)?e.message:undefined;
    this.note({event:'adapter-failure',room,errorType:e instanceof Error?e.name:'unknown',location,assertion,publicState:state});
    throw e;
   }
   for(const cmd of commands){this.send(cmd);this.note({event:'decision',submission:'sent-locally',serverAcknowledgement:'unknown',room,rqid:Number(cmd.split('|').at(-1)),choice:cmd.split('|')[1].slice(8)});}
   if(/\n\|(?:win|tie)(?:\||\n|$)/.test(frame)){
    // Preserve the public terminal result without logging the winner's username.
    // A malformed or ambiguous result remains unknown, never a guessed win/loss.
    const results=[...new Set(frame.split('\n').filter(line=>/^\|(?:win|tie)(?:\||$)/.test(line)))];
    const terminal=results.length===1?results[0].split('|'):[];
    const winner=terminal[1]==='win'&&terminal.length===3?normalize(terminal[2]):'';
    const outcome=terminal[1]==='tie'&&terminal.length<=3&&!terminal[2]?'tie':winner?(winner===normalize(this.name)?'win':'loss'):'unknown';
    this.terminalRooms.add(room);this.activeRoom=null;
    const observation=this.router.lastTerminalObservation;
    this.note({event:'terminal',room,outcome,...(observation?{observation}:{})});
   }
   return;
  }
  const pause=ownerPause(frame);
  const lines=frame.split('\n');
  for(const line of lines){
   const f=line.split('|');
   if(f[1]==='challstr'){
    if(this.logged){
     this.logged=false;this.paused=false;this.ready=false;this.fatal=true;
     throw Error('Authentication challenge after login');
    }
    this.send('|/trn '+this.name+',0,'+this.token);
   }
   if(f[1]==='updateuser'){
    const valid=f[3]==='1'&&normalize(f[2])===normalize(this.name);
    if(!valid){
     const lost=this.logged;
     this.logged=false;this.paused=false;this.ready=false;
     if(lost){this.fatal=true;throw Error('Authenticated identity changed');}
    }else{this.logged=true;}
   }
   if(f[1]==='nametaken'){this.fatal=true;throw Error('Login refused');}
   if(f[1]==='popup'){
    if(/rejected|illegal|not legal|earlier regulation/i.test(line)){this.rejected=true;this.fatal=true;throw Error('Team or ladder rejected');}
    if(this.logged){this.paused=pause===true;if(this.paused)this.note({event:'owner-pause-confirmed'});}
   }
   if(f[1]==='updatesearch'){
    try{const x=JSON.parse(f.slice(2).join('|'));this.note({event:'search-state',games:Object.keys(x.games||{}).length});}catch{}
   }
  }
  if(!this.drainOnly&&this.logged&&this.paused&&!this.ready){this.send('|/utm '+this.team);this.ready=true;this.note({event:'team-upload-requested',serverAcknowledgement:'unknown'});}
 }
}
async function main(){
 const name=process.env.ARENA_BOT_NAME,token=process.env.ARENA_BOT_TOKEN,fixture=process.env.ARENA_TEAM_FIXTURE;
 assert(name&&token?.startsWith('pka_')&&['commander-control','chimera-control'].includes(fixture));
 assert(process.env.ARENA_OWNER_PAUSED==='true','Owner must confirm pause before startup');
 const team=importTeam(fs.readFileSync('../arena/'+fixture+'.txt','utf8'));assert(validateTeam(team).ok);
 for(const s of team)assert.equal(Object.values(s.evs).reduce((a,b)=>a+b,0),66);
 const packed=packTeam(team),dex=loadDex(),hash=createHash('sha256').update(packed).digest('hex');
 fs.mkdirSync('../reports/arena-client',{recursive:true});
 const note=o=>{const entry={at:new Date().toISOString(),name,teamHash:hash,...o};console.log(JSON.stringify(entry));fs.appendFileSync('../reports/arena-client/events.jsonl',JSON.stringify(entry)+'\n');};
 let halted=false,attempts=0,ws:any;
 process.on('SIGTERM',()=>{note({event:'termination-signal',warning:'Owner should pause and drain before stopping process'});halted=true;ws?.close(1000);});
 process.on('SIGINT',()=>{halted=true;ws?.close(1000);});
 while(!halted){
  const router=new Router(room=>{const a=makePlayer({type:'heuristic'},dex,hash32(room));return new Room(room,team,a.assume,a.player);});
  const result=await new Promise(resolve=>{
   ws=new WebSocket('wss://vgc.bot/showdown/websocket');
   let failed=false,finished=false;
   const session=new Session({name,token,team:packed,router,send:s=>ws.send(s),note});
   const timer=setTimeout(()=>{if(!session.logged||!session.ready){failed=true;note({event:'startup-gate-failed'});ws.close(1000);}},45000);
   ws.addEventListener('message',e=>{
    try{session.receive(String(e.data));if(session.logged&&session.ready){clearTimeout(timer);}}
    catch(e){failed=true;note({event:'protocol-failure',errorType:e instanceof Error?e.name:'unknown'});ws.close(1000);}
   });
   ws.addEventListener('error',()=>note({event:'socket-error'}));
   ws.addEventListener('close',e=>{if(finished)return;finished=true;clearTimeout(timer);resolve({code:e.code,failed:failed||session.fatal});});
  });
  note({event:'disconnected',code:result.code});
  if(result.failed||result.code===4001||halted){process.exitCode=result.failed?1:0;break;}
  if(++attempts>8){note({event:'reconnect-limit'});process.exitCode=1;break;}
  await new Promise(r=>setTimeout(r,5000));
 }
}
if(process.env.ARENA_RUN_CLIENT==='true')await main();
