// Owner laptop only. This observer never receives the socket or returns a choice.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {adapt} from '../adaptive/preview.mjs';
import {fingerprint} from '../../arena/roster.mjs';

function append(file, entry) {
 fs.appendFileSync(file, JSON.stringify(entry)+'\n', {mode:0o600,flush:true});
}

export function captureEvent(record) {
 const {publicState,location,assertion,errorType,...safe}=record;
 if(record.event!=='adapter-failure')return safe;
 // Only retain fixed diagnostic categories and a bounded source coordinate.
 const {at,name,hash,profile,fixture,mode,event,room,attempt}=safe;
 const result={at,name,hash,profile,fixture,mode,event,room,attempt};
 // Never copy the state or server text. Emit only known adapter issue codes.
 const codes=["replace","-transform","-sethp","-copyboost","-swapboost","-invertboost","-clearpositiveboost","-swapsideconditions","swap","server-error","invalid-clearnegativeboost-target","typechange","typeadd"];
 const issues=publicState?.unsupportedEffects;
 if(Array.isArray(issues)&&issues.length){
  result.issueCodes=codes.filter(code=>issues.includes(code));
  if(issues.some(code=>!codes.includes(code)))result.issueCodes.push('unknown');
 }
 const known=['Own request not matched to team','Active order differs from native request','Active position not confirmed','Missing or ambiguous opponent state','Policy choice outside enumerated legal choices','Switch cannot be matched to OTS','Missing sheet for switch','Complete OTS required'];
 result.errorType=['Error','AssertionError','TypeError','RangeError','SyntaxError','ReferenceError'].includes(errorType)?errorType:'unknown';
 if(known.includes(assertion))result.assertion=assertion;
 if(typeof location==='string' && /^(?:arena_state_adapter|arena_live_client|arena_supervised_trial|actions|heuristic)\.ts:[1-9]\d{0,5}:[1-9]\d{0,5}$/.test(location))result.location=location;
 return result;
}

export function openCapture(directory, name) {
 assert(!process.env.CI && !process.env.GITHUB_ACTIONS && process.env.ARENA_OWNER_PAUSED==='true');
 assert(path.isAbsolute(directory) && fs.realpathSync(directory)===directory);
 const stat=fs.statSync(directory);
 assert(stat.uid===process.getuid() && !(stat.mode & 0o077) && !fs.readdirSync(directory).length);
 const root=path.dirname(path.dirname(directory));
 assert(path.basename(path.dirname(directory))==='sessions');
 assert(!(fs.statSync(root).mode & 0o077) && fs.statSync(root).uid===process.getuid());
 assert(fs.readFileSync(path.join(root,'.initialized'),'utf8')==='private-cycle-v1\n');
 for(let p=root;p!==path.dirname(p);p=path.dirname(p)){
  const git=path.join(p,'.git');
  assert(!fs.existsSync(path.join(git,'HEAD')) && !(fs.existsSync(git)&&fs.statSync(git).isFile()));
 }
 const session=path.basename(directory);
 assert(/^[a-f0-9]{32}$/.test(session));
 const {token,history,checkpoint,revision}=JSON.parse(fs.readFileSync(0,'utf8'));
 assert(Array.isArray(history)&&/^[a-f0-9]{64}$/.test(checkpoint)&&/^[a-f0-9]{40}$/.test(revision));
 const trainer=name==='Zhu Li'?'Reina':'Kaede';
 assert(history.every(r=>r.trainer===trainer));
 const events=path.join(directory,'events.jsonl');
 const shadow=path.join(directory,'shadow.jsonl');
 for(const file of [events,shadow])fs.writeFileSync(file,'',{flag:'wx',mode:0o600});
 append(shadow,{schema:'local-shadow.v1',session,trainer,revision,checkpoint,historyRooms:history.length});
 const pending=new Map();
 const matchups=Map.groupBy(history,r=>r.fingerprint);
 let failed=false;
 function warn(){
  if(!failed)console.log('CAPTURE_ERROR');
  failed=true;
 }
 function diagnose(record){
  const {room,attempt,rqid,choice,hash}=record;
  const info=pending.get(room);
  pending.delete(room);
  const report={room,attempt,rqid,teamHash:hash,baseline:choice};
  if(!info || info.baseline!==choice){
   append(shadow,{...report,reason:'context-unavailable'});
   return;
  }
  const key=fingerprint(info.oppTeam);
  const diagnostics={};
  // An already inventoried room (e.g. replay after reconnect) cannot teach itself.
  const prior=(matchups.get(key)??[]).filter(row=>row.room!==room);
  const proposal=adapt(choice,info,trainer,hash,prior,diagnostics);
  assert(/^team [1-6]{4}$/.test(proposal)&&[...proposal].sort().join('')===[...choice].sort().join(''));
  append(shadow,{...report,side:info.side,rosterFingerprint:key??null,proposal,...diagnostics});
 }
 return {
  token,
  observe(room,player){
   const original=player.preview.bind(player);
   player.preview=info=>{
    const baseline=original(info);
    // Keep only the fields needed by fingerprint and adapt. No private request or replay.
    try {
     pending.set(room,{baseline,side:info.side,myTeam:info.myTeam.map(({species})=>({species})),
      oppTeam:info.oppTeam.map(({species,ability,item,moves})=>({species,ability,item,moves:[...moves]}))});
    } catch { pending.delete(room); }
    return baseline;
   };
  },
  note(record){
   // Suppress diagnostic state and arbitrary error text on failed sessions.
   try { append(events,captureEvent(record)); } catch { warn(); }
   if(record.event==='decision'&&record.choice.startsWith('team ')){
    try { diagnose(record); } catch { console.log('SHADOW_ERROR'); }
   }
   if(['SUPERVISED_READY_PAUSED','STOP_NEW_WORK_REQUESTED','OPERATOR_PAUSE_NOW',
       'protocol-failure','TRIAL_STOPPED'].includes(record.event)){
    if(!failed||record.event!=='SUPERVISED_READY_PAUSED')console.log(record.event);
   }
  },
  finish(result){
   // A failed capture must never acquire a clean completion receipt.
   if(failed){process.exitCode=1;return;}
   const temp=path.join(directory,'receipt.pending');
   fs.writeFileSync(temp,JSON.stringify(result,null,2),{flag:'wx',mode:0o600,flush:true});
   fs.renameSync(temp,path.join(directory,'receipt.json'));
   const fd=fs.openSync(directory,'r');
   try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  }
 };
}
