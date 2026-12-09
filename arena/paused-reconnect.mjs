import {ownerPause} from './owner-state.mjs';
// Bounded arena preflight: owner pause verified, exact team uploaded, disconnect/relogin.
// No matchmaking, challenge, or battle commands. Never log server text or tokens.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const name=process.env.ARENA_BOT_NAME,token=process.env.ARENA_BOT_TOKEN;
assert(name&&token?.startsWith('pka_'),'Missing bot identity or token');
const path=process.env.ARENA_READY_DIR||'arena-ready';
const receipt=JSON.parse(fs.readFileSync(path+'/receipt.json','utf8'));
const team=fs.readFileSync(path+'/team.packed','utf8');
assert(receipt.nativeValidation==='pass'&&receipt.packedRoundTrip==='pass'&&receipt.format==='gen9championsvgc2026regmdots');
assert.equal(createHash('sha256').update(team).digest('hex'),receipt.sha256);
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function attempt(number){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
  let logged=false,paused=false,uploaded=false,done=false,grace;
  const timer=setTimeout(()=>finish(false,'Handshake timed out'),45000);
  function finish(ok,reason){
   if(done)return;done=true;clearTimeout(timer);clearTimeout(grace);
   if(ok)resolve({attempt:number,authenticated:logged,pauseConfirmed:paused,teamSent:uploaded,observation:'no rejection observed'});
   else reject(new Error(reason));
   try{ws.close(1000,'paused preflight complete')}catch{}
  }
  ws.addEventListener('message',ev=>{
   if(done)return;
   for(const line of String(ev.data).split('\n')){
    const f=line.split('|');
    if(line.startsWith('>battle-')||f[1]==='request'){finish(false,'Unexpected battle traffic: owner pause not effective');return;}
    if(f[1]==='challstr')ws.send('|/trn '+name+',0,'+token);
    if(f[1]==='updateuser'&&f[3]==='1'&&norm(f[2])===norm(name))logged=true;
    if(f[1]==='nametaken'){finish(false,'Authentication rejected');return;}
    if(f[1]==='popup'){
     paused=logged&&ownerPause(String(ev.data))===true;
     if(/reject|illegal|invalid|not legal|earlier regulation/i.test(line)){finish(false,'Server rejected team or ladder');return;}
    }
   }
   if(logged&&paused&&!uploaded){uploaded=true;ws.send('|/utm '+team);grace=setTimeout(()=>finish(true),12000);}
  });
  ws.addEventListener('error',()=>finish(false,'Socket error'));
  ws.addEventListener('close',ev=>{if(!done)finish(false,ev.code===4001?'Duplicate login: stop rather than reconnect':'Unexpected socket close '+ev.code);});
 });
}
const attempts=[];
attempts.push(await attempt(1));await sleep(5000);attempts.push(await attempt(2));
const result={name,sha256:receipt.sha256,format:receipt.format,attempts,scope:'paused real-server authentication, team send and deliberate reconnect; no explicit server team acceptance or match completion'};
console.log(JSON.stringify(result));fs.writeFileSync(path+'/preflight.json',JSON.stringify(result,null,2));
