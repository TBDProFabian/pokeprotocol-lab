// Real transport soak, always owner-paused. No battle commands or activation.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import WebSocket from 'ws';
import {importTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {Session} from './arena_live_client.ts';
const name=process.env.ARENA_BOT_NAME,token=process.env.ARENA_BOT_TOKEN,fixture=process.env.ARENA_TEAM_FIXTURE;
assert(name&&token?.startsWith('pka_')&&['chimera-control','commander-control'].includes(fixture));
const team=importTeam(fs.readFileSync('../arena/'+fixture+'.txt','utf8'));
assert(validateTeam(team).ok,'Illegal fixture');
for(const s of team){assert.equal(Object.values(s.evs).reduce((a,b)=>a+b,0),66);assert.equal(s.moves.length,4,'Incomplete fixture');}
const packed=packTeam(team),hash=createHash('sha256').update(packed).digest('hex');
const path='../reports/arena-soak/'+fixture;fs.mkdirSync(path,{recursive:true});
const note=o=>{const rec={at:new Date().toISOString(),name,hash,...o};console.log(JSON.stringify(rec));fs.appendFileSync(path+'/events.jsonl',JSON.stringify(rec)+'\n');};
async function run(attempt){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket('wss://vgc.bot/showdown/websocket');
  let pending='',sent=false,done=false,pings=0,pongs=0,awaiting=false,readyAt=0,heartbeat,hold;
  const startup=setTimeout(()=>finish(false,'startup timeout'),45000);
  const total=setTimeout(()=>finish(false,'absolute time cap'),150000);
  const session=new Session({name,token,team:packed,router:{feed(){throw Error('Unexpected battle');}},send:s=>{
   if(s.startsWith('|/trn ')){ws.send(s);return;}
   if(s.startsWith('|/utm ')){pending=s;return;}
   throw Error('Unexpected outgoing command');
  },note:o=>note({attempt,...o})});
  function finish(ok,reason){
   if(done)return;done=true;clearTimeout(startup);clearTimeout(total);clearInterval(heartbeat);clearTimeout(hold);
   const result={attempt,pass:ok,reason,authenticated:session.logged,paused:session.paused,teamSent:sent,pings,pongs,readyMs:readyAt?Date.now()-readyAt:0};
   note(result);try{ws.close(1000)}catch{}
   const kill=setTimeout(()=>ws.terminate(),3000);
   ws.once('close',()=>clearTimeout(kill));
   if(ok)resolve(result);else reject(Error(reason));
  }
  ws.on('message',data=>{
   if(done)return;
   const frame=String(data);
   try{
    if(/(?:^|\n)>battle-|(?:^|\n)\|request\|/.test(frame))throw Error('Unexpected battle traffic while paused');
    for(const line of frame.split('\n')){
     if(line.startsWith('|popup|')&&/reject|illegal|invalid|not legal|earlier regulation/i.test(line))throw Error('Server rejection');
     if(line.startsWith('|updatesearch|')){const state=JSON.parse(line.slice('|updatesearch|'.length));if(Object.keys(state.games||{}).length)throw Error('Active game while paused');}
    }
    session.receive(frame);
    if(session.logged&&session.paused&&pending&&!sent){
     ws.send(pending);pending='';sent=true;readyAt=Date.now();clearTimeout(startup);
     heartbeat=setInterval(()=>{if(awaiting){finish(false,'heartbeat missed');return;}awaiting=true;pings++;ws.ping();},30000);
     hold=setTimeout(()=>finish(pongs>=3&&!awaiting,pongs>=3&&!awaiting?'paused soak complete':'insufficient heartbeat replies'),105000);
    }
   }catch{finish(false,'paused protocol contract failed');}
  });
  ws.on('pong',()=>{if(awaiting){awaiting=false;pongs++;note({event:'pong',attempt,pongs});}});
  ws.on('error',()=>finish(false,'socket error'));
  ws.on('close',e=>{if(!done)finish(false,e===4001?'duplicate login, stop':'unexpected disconnect '+e);});
 });
}
const receipts=[await run(1)];await new Promise(r=>setTimeout(r,5000));receipts.push(await run(2));
const result={pass:true,name,hash,receipts,scope:'integrated Session on real transport; owner-paused authentication, team upload, heartbeat and deliberate reconnect; not live battle or persistent hosting certification'};
fs.writeFileSync(path+'/receipt.json',JSON.stringify(result,null,2));note(result);
