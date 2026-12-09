import {ownerPause} from './owner-state.mjs';
// Paused first-login probe only. Never a battle player.
import assert from 'node:assert/strict';
const name=process.env.ARENA_BOT_NAME||'Zhu Li';
const token=process.env.ARENA_BOT_TOKEN;
if(!token?.startsWith('pka_')) throw Error('Missing arena token secret');
if(process.env.ARENA_PAUSED_CONFIRMATION!=='true') throw Error('Confirm bot is paused before connecting');
const normalize=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
let loggedIn=false,paused=false,done=false;
const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
const timer=setTimeout(()=>finish(false,'No paused-login confirmation within 30 seconds'),30000);
function finish(ok,reason){
 if(done)return;done=true;clearTimeout(timer);
 console.log(reason);process.exitCode=ok?0:1;
 try{ws.close(1000,'paused login probe finished');}catch{}
}
ws.addEventListener('message',event=>{
 for(const line of String(event.data).split('\n')){
  const fields=line.split('|');
  if(fields[1]==='challstr'){
   ws.send('|/trn '+name+',0,'+token);
  }else if(fields[1]==='updateuser'&&fields[3]==='1'&&normalize(fields[2])===normalize(name)){
   loggedIn=true;
  }else if(fields[1]==='popup'){
   paused=loggedIn&&ownerPause(String(event.data))===true;
  }else if(fields[1]==='nametaken'){
   const reason=fields.slice(3).join('|').toLowerCase();
   const category=/too many|rate limit|try again/.test(reason)?'rate limited':/belongs to|another (bot|name)|token is for|token.*different/.test(reason)?'token belongs to a different bot':/token|password|invalid|wrong/.test(reason)?'name or token invalid':'unspecified rejection';
   finish(false,'Arena refused login: '+category+' (server text suppressed to protect secrets)');
  }else if(fields[1]==='request'||line.startsWith('>battle-')){
   finish(false,'Unexpected battle traffic: pause bot on arena account immediately');
  }
 }
 if(loggedIn&&paused)finish(true,'PASS: authenticated and owner pause confirmed. No team uploaded; no battle attempted.');
});
ws.addEventListener('error',()=>finish(false,'Arena WebSocket connection failed'));
ws.addEventListener('close',()=>{if(!done)finish(false,'Arena disconnected before paused-login confirmation');});
