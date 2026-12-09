import {ownerPause} from './owner-state.mjs';
// Manual, owner-paused upload only. Does not play battles.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const name=process.env.ARENA_BOT_NAME||'Zhu Li',token=process.env.ARENA_BOT_TOKEN;
assert(token?.startsWith('pka_'),'Missing arena token secret');
assert(process.env.ARENA_PAUSED_CONFIRMATION==='true','Owner pause confirmation missing');
const packed=fs.readFileSync('arena-ready/team.packed','utf8');
const receipt=JSON.parse(fs.readFileSync('arena-ready/receipt.json','utf8'));
assert(receipt.nativeValidation==='pass'&&receipt.packedRoundTrip==='pass'&&receipt.format==='gen9championsvgc2026regmdots');
assert.equal(createHash('sha256').update(packed).digest('hex'),receipt.sha256);
assert(packed&&!/[\r\n]/.test(packed));
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
let logged=false,paused=false,sent=false,done=false,grace;
const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
const timeout=setTimeout(()=>finish(false,'No complete paused upload receipt within 40 seconds'),40000);
function finish(ok,message){if(done)return;done=true;clearTimeout(timeout);clearTimeout(grace);console.log(message);process.exitCode=ok?0:1;try{ws.close(1000,'paused team probe finished');}catch{}}
ws.addEventListener('message',event=>{
 if(done)return;
 for(const line of String(event.data).split('\n')){
  const f=line.split('|');
  if(line.startsWith('>battle-')||f[1]==='request'){finish(false,'Unexpected battle traffic; owner must check pause immediately');return;}
  if(f[1]==='challstr')ws.send('|/trn '+name+',0,'+token);
  if(f[1]==='updateuser'&&f[3]==='1'&&norm(f[2])===norm(name))logged=true;
  if(f[1]==='nametaken'){finish(false,'Arena refused login');return;}
  if(f[1]==='popup'){
   paused=logged&&ownerPause(String(event.data))===true;
   if(/reject|illegal|invalid|not legal/i.test(line)){finish(false,'Arena reported a rejection; inspect account team status');return;}
  }
 }
 if(logged&&paused&&!sent){sent=true;ws.send('|/utm '+packed);grace=setTimeout(()=>finish(true,'SENT: locally validated team uploaded while paused; no rejection observed during 10-second observation. Not an explicit server acceptance acknowledgment.'),10000);}
});
ws.addEventListener('error',()=>finish(false,'WebSocket error'));
ws.addEventListener('close',()=>{if(!done)finish(false,'Disconnected before upload observation completed');});
