import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pausedAttempt} from '../arena/paused-reconnect.mjs';

const identity='trainer-fixture';
const token='pka_do-not-record';
const packed='do-not-record-packed-team';
const challenge='|challstr|0|do-not-record-challenge';
const auth='|updateuser|'+identity+'|1';
const pause="|popup|This bot's owner paused it: the arena starts nothing new for it until they resume it from their account. It plays what it is playing, and the rest of any best-of set it is in.";

function fixture(options={}){
 let time=0,next=0;
 const timers=new Map();
 class Socket extends EventTarget{
  sent=[];
  send(text){this.sent.push(text);}
  close(){}
  message(data){this.dispatchEvent(new MessageEvent('message',{data}));}
  open(){this.dispatchEvent(new Event('open'));}
 }
 const socket=new Socket();
 const promise=pausedAttempt({number:2,name:identity,token,team:packed,connect:()=>socket,
  clock:()=>time,deadlineMs:45,graceMs:12,...options,
  schedule(fn,ms){const id=++next;timers.set(id,{at:time+ms,fn});return id;},
  cancel(id){timers.delete(id);}});
 function advance(until){
  for(;;){
   const upcoming=[...timers].sort((a,b)=>a[1].at-b[1].at).find(([,x])=>x.at<=until);
   if(!upcoming)break;
   const [id,{at,fn}]=upcoming;timers.delete(id);time=at;fn();
  }
  time=until;
 }
 return {socket,promise,advance};
}

for(const [waitingFor,frames,opened] of [
 ['socket-open',[],false],['challenge',[],true],['authentication',[challenge],true],
 ['owner-pause',[challenge,auth],true],
]){
 test('deadline identifies '+waitingFor,async()=>{
  const run=fixture();
  if(opened)run.socket.open();
  frames.forEach(frame=>run.socket.message(frame));
  run.advance(45);
  const result=await run.promise;
  assert.equal(result.reason,'deadline');
  assert.equal(result.waitingFor,waitingFor);
  assert.equal(result.elapsedMs,45);
  assert.equal(result.attempt,2);
 });
}

test('late grace times out after an otherwise authorized upload',async()=>{
 const run=fixture();run.socket.open();
 run.socket.message(challenge);run.socket.message(auth);
 run.advance(40);run.socket.message(pause);run.advance(45);
 const r=await run.promise;
 assert.equal(r.waitingFor,'grace');assert.equal(r.teamSent,true);
 assert.equal(r.reason,'deadline');assert.equal(r.serverAcknowledgement,'unknown');
});

test('reordered or ambiguous pause cannot authorize an upload',async()=>{
 const run=fixture();run.socket.open();run.socket.message(auth);
 run.socket.message(challenge);run.socket.message(pause);run.socket.message(auth);
 run.socket.message(pause+'\n|popup|Unrecognized do-not-record');
 assert.equal(run.socket.sent.length,1);
 run.advance(45);const r=await run.promise;
 assert.equal(r.waitingFor,'owner-pause');
 assert.deepEqual(r.stages.filter(x=>x.stage==='owner-pause').map(x=>x.classification),[
  'before-authentication','unrecognized-or-contradictory',
 ]);
 assert(!JSON.stringify(r).includes('do-not-record'));
});

test('exact authenticated pause authorizes one upload and no acknowledgement is inferred',async()=>{
 const run=fixture();
 run.socket.open();run.socket.message(challenge);run.socket.message(auth);
 run.advance(3);run.socket.message(pause);run.socket.message(pause);
 run.advance(15);
 const result=await run.promise;
 assert.equal(result.ok,true);
 assert.equal(result.serverAcknowledgement,'unknown');
 assert.deepEqual(run.socket.sent,['|/trn '+identity+',0,'+token,'|/utm '+packed]);
 assert.deepEqual(result.stages.map(({stage})=>stage),['connecting','socket-open','challenge-received',
  'authentication-accepted','owner-pause','upload-transmitted','grace-complete']);
 assert.equal(result.stages.at(-1).elapsedMs,15);
 assert(!JSON.stringify(result).includes('do-not-record'));
});

test('state contradiction during grace prevents a successful receipt',async()=>{
 const run=fixture();run.socket.open();
 for(const frame of [challenge,auth,pause,'|popup|Your owner has unpaused this bot'])run.socket.message(frame);
 assert.equal((await run.promise).reason,'owner-pause-lost');
});

test('CLI writes the sanitized diagnostic when prepared inputs are unavailable',()=>{
 const temp=mkdtempSync(join(tmpdir(),'arena-offline-test-'));
 try{
  const script=fileURLToPath(new URL('../arena/paused-reconnect.mjs',import.meta.url));
  // Empty credentials fail input validation before any WebSocket can be constructed.
  const result=spawnSync(process.execPath,[script],{env:{...process.env,ARENA_READY_DIR:temp,
   ARENA_BOT_NAME:'',ARENA_BOT_TOKEN:''}});
  assert.equal(result.status,1);
  assert.deepEqual(JSON.parse(readFileSync(join(temp,'preflight-diagnostic.json'),'utf8')),{
   schema:'pokeprotocol.arena-preflight.v1',status:'failed',reason:'invalid-prepared-input',attempts:[],
  });
  assert.equal(existsSync(join(temp,'preflight.json')),false);
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test('CRLF framing is accepted only for the exact authenticated pause phrase',async()=>{
 const run=fixture();run.socket.open();
 run.socket.message([challenge,auth,pause].join('\r\n')+'\r\n');
 run.advance(12);
 assert.equal((await run.promise).ok,true);
 assert.equal(run.socket.sent.length,2);
 const ambiguous=fixture();ambiguous.socket.open();
 ambiguous.socket.message([challenge,auth,pause,'|popup|Owner status unknown'].join('\r\n'));
 ambiguous.advance(45);
 assert.equal((await ambiguous.promise).teamSent,false);
});

test('room-scoped pause cannot authorize a paused reconnect upload',async()=>{
 const run=fixture();
 run.socket.open();
 for(const frame of [challenge,auth,'>other-room\r\n'+pause])run.socket.message(frame);
 run.advance(45);
 const result=await run.promise;
 assert.equal(result.teamSent,false);
 assert(result.stages.some(stage=>stage.classification==='room-scoped'));
});

test('room-scoped authentication cannot authorize a later global pause',async()=>{
 const run=fixture();
 run.socket.open();
 for(const frame of [challenge,'>other-room\r\n'+auth,pause])run.socket.message(frame);
 run.advance(45);
 const result=await run.promise;
 assert.equal(result.authenticated,false);
 assert.equal(result.teamSent,false);
});

test('diagnostic-only operation emits fixed categories and never uploads on exact pause',async()=>{
 const run=fixture({diagnosticOnly:true});
 run.socket.open();
 for(const frame of [challenge,auth,'|popup|The owner paused service for PRIVATE_DATA',pause])run.socket.message(frame);
 const result=await run.promise;
 assert.equal(result.teamSent,false);
 assert.equal(result.reason,'diagnostic-exact-pause');
 assert.deepEqual(result.popupShapes.map(x=>x.category),['pause-like-variant','exact-pause']);
 assert(!JSON.stringify(result).includes('PRIVATE_DATA'));
});

// The old speculative wording and self-cancelsearch are not owner-pause authorization.
test('only the documented owner notice authorizes upload',async()=>{
 for(const notice of ['|popup|Your owner has paused this bot',
  '|popup|The arena starts nothing new for this bot: it plays what it is playing, and the rest of any best-of set it is in. Once |updatesearch| lists no games it can go offline without losing anything. /search, or logging in again, undoes this.',
  '|popup|This bot can play again.',pause+'\n|popup|This bot can play again.']){
  const run=fixture();run.socket.open();
  for(const frame of [challenge,auth,notice])run.socket.message(frame);
  run.advance(45);assert.equal((await run.promise).teamSent,false);
 }
});
test('documented resume notice revokes pause during grace',async()=>{
 const run=fixture();run.socket.open();
 for(const frame of [challenge,auth,pause,'|popup|This bot can play again.'])run.socket.message(frame);
 assert.equal((await run.promise).reason,'owner-pause-lost');
});
