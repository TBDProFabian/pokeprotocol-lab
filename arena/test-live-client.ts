import assert from 'node:assert/strict';
import {Session} from './arena_live_client.ts';
const sent=[],events=[];
let calls=0;
const router={feed(frame){calls++;return frame.includes('|request|')?['battle-gen9championsvgc2026regmdots-1|/choose team 1234|7']:[];}};
const s=new Session({name:'test',token:'fake-test-token',team:'fake-team',router,send:x=>sent.push(x),note:x=>events.push(x)});
s.receive('|challstr|1|challenge');assert.equal(sent[0],'|/trn test,0,fake-test-token');
s.receive('|updateuser| Guest|0|1|{}');assert.equal(sent.length,1);
s.receive('|updateuser| test|1|1|{}');assert.equal(sent.length,1);
assert.equal(s.ready,false);
s.receive('|popup|Your owner has unpaused this bot');assert(!s.ready);
s.receive("|popup|This bot's owner paused it: the arena starts nothing new for it until they resume it from their account. It plays what it is playing, and the rest of any best-of set it is in.");assert(s.ready);assert.equal(sent[1],'|/utm fake-team');
const room='>battle-gen9championsvgc2026regmdots-1';
s.receive(room+'\n|init|battle');
assert.throws(()=>s.receive('>battle-gen9championsvgc2026regmdots-2\n|init|battle'),/Another Arena battle/);
s.receive(room+'\n|request|{"rqid":7}');
assert.equal(calls,2);assert.equal(sent.at(-1),'battle-gen9championsvgc2026regmdots-1|/choose team 1234|7');
s.receive(room+'\n|win|test');s.receive(room+'\n|win|test');
assert.equal(events.filter(e=>e.event==='terminal').length,1);
assert.equal(events.find(e=>e.event==='terminal').outcome,'win');
assert.throws(()=>s.receive('>battle-unsupported-1\n|init|battle'),/Unexpected ladder/);
assert.throws(()=>s.receive('|popup|Your team was rejected'),/rejected/);
assert(!JSON.stringify(events).includes('fake-test-token'));
console.log(JSON.stringify({pass:true,scope:'mock transport protocol; not live matchmaking, socket liveness, or continuous hosting certification'}));
const drainSent=[];
const drain=new Session({name:'test',token:'fake-test-token',team:'fake-team',router,
 send:x=>drainSent.push(x),note:()=>{},drainOnly:true,drainRoom:room.slice(1)});
assert.throws(()=>drain.receive(room+'\n|init|battle'),/authorization/);
drain.receive('|updateuser| test|1|1|{}');
drain.receive("|popup|This bot's owner paused it: the arena starts nothing new for it until they resume it from their account. It plays what it is playing, and the rest of any best-of set it is in.");
assert.equal(drainSent.length,0,'draining never sends a team');
assert.throws(()=>drain.receive('>battle-gen9championsvgc2026regmdots-2\n|init|battle'),/authorization/);
drain.receive(room+'\n|request|{"rqid":7}');
assert.equal(drainSent.length,1);
assert.match(drainSent[0],/\|\/choose /);

// Supervised admission is owned by the persistent outer TrialGuard, while Session
// still rejects simultaneous rooms and routes subsequent serial rooms.
const serial=new Session({name:'test',token:'fake-test-token',team:'fake-team',router,
 send:()=>{},note:()=>{},drainOnly:true,supervisedAdmission:true});
assert.throws(()=>serial.receive(room+'\n|init|battle'),/authorization/);
serial.receive('|updateuser| test|1|1|{}');
serial.receive(room+'\n|init|battle');
assert.throws(()=>serial.receive('>battle-gen9championsvgc2026regmdots-2\n|init|battle'),/Another Arena battle/);
serial.receive(room+'\n|win|test');
serial.receive('>battle-gen9championsvgc2026regmdots-2\n|init|battle');
serial.receive('>battle-gen9championsvgc2026regmdots-2\n|win|test');

for(const identity of ['|updateuser| Guest|0|1|{}','|updateuser| other|1|1|{}']){
 const auth=new Session({name:'test',token:'fake-test-token',team:'fake-team',router,send:()=>{},note:()=>{},supervisedAdmission:true});
 auth.receive('|updateuser| test|1|1|{}');
 assert(auth.logged);
 assert.throws(()=>auth.receive(identity),/Authenticated identity changed/);
 assert(!auth.logged&&!auth.ready&&!auth.paused&&auth.fatal);
 assert.throws(()=>auth.receive(room+'\n|init|battle'),/authorization/);
}

// A new authentication challenge must never retain a previous login or send a choice.
const challengedSent=[];
const challenged=new Session({name:'test',token:'fake-test-token',team:'fake-team',router,send:x=>challengedSent.push(x),note:()=>{},supervisedAdmission:true});
challenged.receive('|updateuser| test|1|1|{}');
assert.throws(()=>challenged.receive('|challstr|2|new-challenge\n|updateuser| test|1|1|{}'),/Authentication challenge after login/);
assert(!challenged.logged&&!challenged.paused&&!challenged.ready&&challenged.fatal);
assert.throws(()=>challenged.receive(room+'\n|request|{"rqid":7}'),/authorization/);
assert.equal(challengedSent.length,0);


// Outcome telemetry must not expose the raw winner name, change admission,
// or count duplicate terminal messages as new battles.
const outcomeEvents=[];
const outcomeSession=new Session({name:'Test Trainer',token:'fake-test-token',team:'fake-team',router,
 send:()=>{},note:x=>outcomeEvents.push(x),drainOnly:true,supervisedAdmission:true});
outcomeSession.receive('|updateuser| Test Trainer|1|1|{}');
const outcomes=[
 ['|win|TEST trainer','win'],
 ['|win|Private Opponent Label','loss'],
 ['|tie','tie'],
 ['|tie|','tie'],
 ['|win|','unknown'],
 ['|win|test|extra','unknown'],
 ['|win|Test Trainer\n|win|Test Trainer','win'],
 ['|win|Test Trainer\n|tie','unknown'],
];
for(const [i,[terminal,expected]] of outcomes.entries()){
 const r='>battle-gen9championsvgc2026regmdots-'+(100+i);
 outcomeSession.receive(r+'\n|init|battle');
 outcomeSession.receive(r+'\n'+terminal);
 outcomeSession.receive(r+'\n'+terminal);
 assert.equal(outcomeEvents.filter(e=>e.event==='terminal').length,i+1);
 assert.deepEqual(outcomeEvents.at(-1),{event:'terminal',room:r.slice(1),outcome:expected});
}
assert(!JSON.stringify(outcomeEvents).includes('Private Opponent Label'));
assert(!JSON.stringify(outcomeEvents).includes('fake-test-token'));

// Optional sanitized summary is attached only on the terminal for this room.
const sampleObservation={schema:'pokeprotocol.public-battle-observation.v1',ownSide:'p1',previewObserved:true,truncated:false,turns:1,openings:{p1:[],p2:[]},events:[]};
const summaryEvents=[];
const summaryRouter={lastTerminalObservation:null,feed(frame){this.lastTerminalObservation=frame.includes('|win|')?sampleObservation:null;return [];}};
const summarySession=new Session({name:'test',token:'fake-test-token',team:'fake-team',router:summaryRouter,
 send:()=>{},note:e=>summaryEvents.push(e),supervisedAdmission:true});
summarySession.receive('|updateuser| test|1|1|{}');
summarySession.receive(room+'\n|init|battle');
summarySession.receive(room+'\n|win|test');
summarySession.receive(room+'\n|win|test');
assert.deepEqual(summaryEvents,[{event:'terminal',room:room.slice(1),outcome:'win',observation:sampleObservation}]);
