// Owner-paused preflight only. Diagnostics deliberately exclude frames and identities.
import {ownerPause,OWNER_PAUSE_NOTICE} from './owner-state.mjs';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const url='wss://vgc.bot/showdown/websocket';
const normalize=value=>String(value).toLowerCase().replace(/[^a-z0-9]/g,'');

// Fixed categories only. Unknown message content never leaves this function.
export function popupDiagnostic(lines, scoped) {
 const popups=lines.filter(line=>line.startsWith('|popup|')).map(line=>line.slice(7));
 if(!popups.length)return null;
 const classes=new Set(popups.map(body=>{
  if('|popup|'+body===OWNER_PAUSE_NOTICE)return 'exact-pause';
  if(body==='This bot can play again.'||/\b(?:unpaused|resumed|not paused)\b/i.test(body))return 'resume-like';
  if(/\bpaus(?:e|ed|ing)\b/i.test(body))return 'pause-like-variant';
  return 'other';
 }));
 return {scope:scoped?'room':'global',count:popups.length===1?'one':'many',
  category:classes.size===1?[...classes][0]:'mixed',
  encoding:popups.some(body=>/\|/.test(body))?'extra-fields':
   popups.some(body=>/<[^>]+>|&[a-z]+;/i.test(body))?'markup-like':'plain'};
}

export function pausedAttempt({number,name,token,team,
 connect=()=>new WebSocket(url),clock=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,
 deadlineMs=45000,graceMs=12000,diagnosticOnly=false}){
 return new Promise(resolve=>{
  const start=clock(),stages=[],popupShapes=[];
  let ws,deadline,grace,done=false,open=false,challenge=false,logged=false,paused=false,uploaded=false;
  let waitingFor='socket-open';
  function record(stage,classification){
   if(stages.some(entry=>entry.stage===stage&&entry.classification===classification))return;
   stages.push({stage,elapsedMs:Math.max(0,Math.round(clock()-start)),...(classification?{classification}:{})});
  }
  function finish(reason){
   if(done)return;done=true;
   cancel(deadline);cancel(grace);
   resolve({attempt:number,ok:reason==='observed-grace',reason,waitingFor,
    elapsedMs:Math.max(0,Math.round(clock()-start)),stages,
    authenticated:logged,pauseConfirmed:paused,teamSent:uploaded,serverAcknowledgement:'unknown',popupShapes});
   try{ws?.close(1000,'paused preflight complete');}catch{}
  }
  record('connecting');
  try{ws=connect();}catch{finish('connection-error');return;}
  deadline=schedule(()=>finish('deadline'),deadlineMs);
  ws.addEventListener('open',()=>{
   if(done)return;
   open=true;waitingFor='challenge';record('socket-open');
  });
  ws.addEventListener('message',event=>{
   if(done)return;
   const frame=String(event.data);
   const lines=frame.split(/\r?\n/);
   const scoped=lines.some(line=>line.startsWith('>'));
   const pause=scoped?false:ownerPause(frame);
   try{
    for(const line of frame.split(/\r?\n/)){
     const parts=line.split('|');
     const tag=parts[1];
     if(line.startsWith('>battle-')||tag==='request'){finish('unexpected-battle-traffic');return;}
     if(!scoped&&tag==='challstr'&&open&&!challenge){
      challenge=true;waitingFor='authentication';record('challenge-received');
      ws.send('|/trn '+name+',0,'+token);
     }
     if(!scoped&&tag==='updateuser'&&parts[3]==='1'&&normalize(parts[2])===normalize(name)){
      if(!challenge){record('authentication-ignored','before-challenge');continue;}
      if(!logged){logged=true;waitingFor='owner-pause';record('authentication-accepted');}
     }
     if(tag==='nametaken'){finish('authentication-rejected');return;}
     if(tag==='popup'){
      if(logged){const shape=popupDiagnostic(lines,scoped);
       if(popupShapes.length<8&&!popupShapes.some(row=>JSON.stringify(row)===JSON.stringify(shape)))popupShapes.push(shape);}
      if(/reject|illegal|invalid|not legal|earlier regulation/i.test(line)){finish('team-or-ladder-rejected');return;}
      paused=logged&&pause===true;
      record('owner-pause',!logged?'before-authentication':paused?'exact':scoped?'room-scoped':'unrecognized-or-contradictory');
      if(uploaded&&!paused){finish('owner-pause-lost');return;}
     }
    }
    if(diagnosticOnly&&logged&&paused){finish('diagnostic-exact-pause');return;}
    if(!diagnosticOnly&&logged&&paused&&!uploaded){
     ws.send('|/utm '+team);
     uploaded=true;waitingFor='grace';record('upload-transmitted');
     grace=schedule(()=>{
      waitingFor='complete';record('grace-complete');finish('observed-grace');
     },graceMs);
    }
   }catch{finish('transport-send-error');}
  });
  ws.addEventListener('error',()=>finish('socket-error'));
  ws.addEventListener('close',event=>finish(event.code===4001?'duplicate-login':'socket-closed'));
 });
}

async function main(){
 const name=process.env.ARENA_BOT_NAME,token=process.env.ARENA_BOT_TOKEN;
 const path=process.env.ARENA_READY_DIR||'arena-ready';
 const diagnostic={schema:'pokeprotocol.arena-preflight.v1',status:'failed',reason:'invalid-prepared-input',attempts:[]};
 try{
  if(!name||!token?.startsWith('pka_'))throw new Error();
  const receipt=JSON.parse(fs.readFileSync(path+'/receipt.json','utf8'));
  const team=fs.readFileSync(path+'/team.packed','utf8');
  if(receipt.nativeValidation!=='pass'||receipt.packedRoundTrip!=='pass'
     ||receipt.format!=='gen9championsvgc2026regmdots'
     ||createHash('sha256').update(team).digest('hex')!==receipt.sha256)throw new Error();
  for(let number=1;number<=2;number++){
   const diagnosticOnly=process.env.ARENA_DIAGNOSTIC_ONLY==='true';
   const result=await pausedAttempt({number,name,token,team,diagnosticOnly});
   diagnostic.attempts.push(result);
   diagnostic.reason=result.reason;
   if(diagnosticOnly){diagnostic.status='diagnostic';return;}
   if(!result.ok)return;
   if(number===1)await new Promise(resolve=>setTimeout(resolve,5000));
  }
  const summary={name,sha256:receipt.sha256,format:receipt.format,attempts:diagnostic.attempts.map(attempt=>({
   attempt:attempt.attempt,authenticated:attempt.authenticated,pauseConfirmed:attempt.pauseConfirmed,
   teamSent:attempt.teamSent,observation:'no rejection observed',
  })),scope:'paused real-server preflight; no explicit server acknowledgement or match completion'};
  fs.writeFileSync(path+'/preflight.json',JSON.stringify(summary,null,2)+'\n');
  diagnostic.status='passed';
 }catch{
  if(diagnostic.attempts.length)diagnostic.reason='receipt-write-error';
 }finally{
  // CI has an existing prepared directory. Capture failure evidence even when preparation was absent.
  fs.mkdirSync(path,{recursive:true});
  fs.writeFileSync(path+'/preflight-diagnostic.json',JSON.stringify(diagnostic,null,2)+'\n');
  console.log(JSON.stringify(diagnostic));
  if(!['passed','diagnostic'].includes(diagnostic.status))process.exitCode=1;
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
