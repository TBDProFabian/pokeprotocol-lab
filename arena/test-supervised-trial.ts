import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {importTrialTeam,TrialGuard,CANCEL_NOTICE,processTrialMessage,selectTrialFixture} from './arena_supervised_trial.ts';

const paused="|popup|This bot's owner paused it: the arena starts nothing new for it until they resume it from their account. It plays what it is playing, and the rest of any best-of set it is in.";
const unpaused='|popup|This bot can play again.';
const room='>battle-gen9championsvgc2026regmdots-1';
const other='>battle-gen9championsvgc2026regmdots-2';
const init='\n|init|battle';
const win='\n|win|test';
const noGames='|updatesearch|{"games":{}}';
const nullGames='|updatesearch|{"searching":[],"games":null}';
const active='|updatesearch|{"games":{"room":"active"}}';

let now=0;
const g=new TrialGuard(()=>now);
g.begin();
g.observe(paused);
g.logged=true;g.pendingTeam='packed';
g.observe(noGames);
assert(!g.authorizeTeam(),'pre-auth pause is stale');
assert.throws(()=>g.observe(room+init),/before authorization/);
for(const notice of [unpaused,paused+'.',paused+'\n'+unpaused,unpaused+'\n'+paused]){
 g.observe(notice+'\n'+noGames);
 assert(!g.authorizeTeam(),notice);
}
g.observe(paused);
assert(!g.authorizeTeam(),'requires a fresh empty structured snapshot');
g.observe(active+'\n'+noGames);
assert(!g.authorizeTeam(),'contradictory search snapshots');
g.observe(noGames);
now=45000;
assert(!g.authorizeTeam(),'expired notice');
g.observe(paused+'\n'+nullGames);
assert(g.authorizeTeam());
g.uploaded();
assert.throws(()=>g.observe(room+win),/unadmitted battle/);
assert(g.observe(room+init));
assert.throws(()=>g.observe(other+init),/Another Arena battle/);
assert(g.needsCancel);g.requestedCancel();
g.observe(CANCEL_NOTICE);
g.observe(paused+'\n'+noGames);
assert(!g.drained(),'active room cannot drain');
g.begin();g.pendingTeam='packed';
assert.throws(()=>g.observe(room+init),/before authorization/);
g.logged=true;
assert.throws(()=>g.observe(other+init),/before authorization/);
g.reconnectUploaded();g.requestedCancel();
assert(g.observe(room+init),'authenticated reconnect resumes admitted room');
assert.throws(()=>g.observe(other+init),/Another Arena battle/);
g.observe(CANCEL_NOTICE+'\n'+paused+'\n'+active);
assert(!g.authorizeTeam(),'reconnect cannot reauthorize trial');
g.observe(room+win);
assert.equal(g.observe(room+win),false);
assert.equal(g.terminalCount,1);
assert(!g.drained(),'terminal requires fresh empty state');
assert(g.observe(other+init),'server may deliver second room');
assert(!g.drained());
g.observe(other+win);
assert.equal(g.terminalCount,2);
assert.throws(()=>g.observe(other+'\n|win|different'),/Contradictory terminal/);
for(const malformed of ['{"games":[]}','{}','{','null','{"games":false}','{"games":0}','{"games":""}']){
 assert.throws(()=>g.observe('|updatesearch|'+malformed));
 assert(!g.drained());
}
g.observe(active+'\n'+noGames);
assert(!g.drained());
g.observe(active+'\n'+nullGames);
assert(!g.drained());
g.observe(nullGames);
assert(g.drained(),'two-game serial drain');
g.observe(unpaused);
assert(!g.drained());
assert.throws(()=>g.observe('>battle-other-1'+init),/Unexpected ladder/);

const three=new TrialGuard(()=>now);
three.begin();three.logged=true;three.pendingTeam='packed';
three.observe(paused+'\n'+noGames);three.uploaded();
three.observe(room+init);three.requestedCancel();
three.observe(CANCEL_NOTICE+'\n'+paused+'\n'+active);
three.observe(room+win);
three.observe(other+init);three.observe(other+'\n|win|opponent');
three.begin();three.logged=true;three.reconnectUploaded();three.requestedCancel();
three.observe(CANCEL_NOTICE+'\n'+paused+'\n'+active);
const third='>battle-gen9championsvgc2026regmdots-99';
assert(three.observe(third+init),'third room after between-game reconnect');
three.observe(third+win);
assert.equal(three.terminalCount,3);
assert(!three.drained());
three.observe(nullGames);
assert(three.drained());
three.begin();three.logged=true;three.reconnectUploaded();three.requestedCancel();
three.observe(paused+'\n'+noGames);
assert(!three.drained(),'reconnect must reassert stop-new-work and receive confirmation');
three.observe(CANCEL_NOTICE+'\n'+noGames);assert(three.drained());

const retry=new TrialGuard(()=>0);
for(let i=0;i<4;i++)retry.begin();
assert(!retry.canConnect);
assert.throws(()=>retry.begin(),/reconnect limit/);
let time=0;
const startup=new TrialGuard(()=>time);
startup.begin();startup.logged=true;startup.pendingTeam='packed';
time=120000;
startup.observe(paused+'\n'+noGames);
assert(!startup.authorizeTeam()&&!startup.canConnect);

time=0;
const deadline=new TrialGuard(()=>time);
deadline.begin();deadline.logged=true;deadline.pendingTeam='packed';
deadline.observe(paused+'\n'+noGames);deadline.uploaded();deadline.observe(room+init);
time=899999;
assert(deadline.canConnect);
deadline.begin();deadline.logged=true;deadline.reconnectUploaded();
time=900000;
assert(!deadline.canConnect);
assert.throws(()=>deadline.observe(room+init),/deadline/);
console.log(JSON.stringify({pass:true,scope:'offline serial BO3 admission, pause and stop-new-work, mid/between-game reconnect, terminal dedupe and monotonic budgets'}));

// Pre-first-battle disconnect cannot reuse prior authorization.
const pregame=new TrialGuard(()=>0);
pregame.begin();pregame.logged=true;pregame.pendingTeam='packed';
pregame.observe(paused+'\n'+noGames);pregame.uploaded();
assert(pregame.requiresFreshSupervision);
assert.throws(()=>pregame.begin(),/Fresh supervised start required/);
assert.throws(()=>pregame.reconnectUploaded(),/Unauthorized reconnect/);
assert(!pregame.needsCancel,'no cancellation before first room');
pregame.observe(room+init);assert(pregame.needsCancel);assert(!pregame.requiresFreshSupervision);
pregame.requestedCancel();pregame.observe(CANCEL_NOTICE+'\n'+paused+'\n'+active);
pregame.observe(room+win);
// Evaluate drain only after all room blocks in a message are processed.
const combined=noGames+'\n'+other+init;
assert(!processTrialMessage(combined,block=>{pregame.observe(block);},pregame),'next room in same message invalidates earlier empty snapshot');
pregame.observe(other+win);pregame.observe(noGames);assert(pregame.drained());

import fs from 'node:fs';
import {packTeam,validateTeam} from '../src/engine/sets.ts';
// Dec 17 offline challenger remains outside the live profile registry.
assert.throws(()=>selectTrialFixture('Zhu Li ZhuLChimera','dec17'),/Unregistered/);
const challenger=importTrialTeam(fs.readFileSync('../arena/chimera-20261217-candidate.txt','utf8'));
assert.equal(challenger.length,6);
assert(validateTeam(challenger).ok);
assert(packTeam(challenger).length<=4096);
assert.deepEqual(PS.Teams.unpack(packTeam(challenger)).map(s=>s.species),challenger.map(s=>s.species));
const fixtures=[
 ['Zhu Li','current','commander-20261217'],['Zhu Li ZhuLChimera','current','chimera-control'],
 ['Zhu Li','antimeta','commander-20261221-antimeta'],
 ['Zhu Li','control','commander-control'],['Zhu Li','competitive','commander-012'],
 ['Zhu Li ZhuLChimera','control','chimera-control'],['Zhu Li ZhuLChimera','competitive','chimera-012-liquid-voice'],
 ['Zhu Li ZhuLChimera','exploration','chimera-012-exploration']
] as const;
for(const [trainer,profile,expected] of fixtures){
 assert.equal(selectTrialFixture(trainer,profile),expected);
 const team=importTrialTeam(fs.readFileSync('../arena/'+expected+'.txt','utf8'));
 assert.equal(team.length,6);
 const legality=validateTeam(team);
 assert(legality.ok,'Native legality: '+expected+' '+JSON.stringify(legality));
 for(const mon of team){assert.equal(mon.moves.length,4);assert.equal(Object.values(mon.evs).reduce((a,b)=>a+b,0),66);}
 assert(packTeam(team).length<=4096,'Arena upload limit');
 if(trainer==='Zhu Li'){assert(team.some(mon=>mon.species==='Dondozo'));assert(team.some(mon=>mon.species.startsWith('Tatsugiri')));}
}
assert.equal(selectTrialFixture('Zhu Li',undefined),'commander-20261217');
assert.equal(selectTrialFixture('Zhu Li ZhuLChimera',undefined),'chimera-control');
const current=importTrialTeam(fs.readFileSync('../arena/commander-20261217.txt','utf8'));
const restored=PS.Teams.unpack(packTeam(current));
assert.deepEqual(restored.map(m=>m.species),["Dondozo","Tatsugiri-Droopy","Rillaboom","Gholdengo","Glimmora","Gliscor"]);
for(const [i,mon] of restored.entries()){
 assert.equal(mon.shiny,true);
 assert.equal(mon.level,50);
 for(const key of ['item','ability','nature','moves','evs'])assert.deepEqual(mon[key],current[i][key]);
}
assert.throws(()=>selectTrialFixture('Zhu Li','exploration'),/Unregistered/);
assert.throws(()=>selectTrialFixture('Zhu Li ZhuLChimera','antimeta'),/Unregistered/);
assert.throws(()=>selectTrialFixture('Zhu Li ZhuLChimera','../commander-control'),/Unregistered/);
assert.throws(()=>selectTrialFixture('constructor','control'),/Unknown trainer/);
assert.throws(()=>selectTrialFixture('Zhu Li','constructor'),/Unregistered/);
console.log(JSON.stringify({pass:true,scope:'trainer-specific immutable session fixture selection and native legality'}));

// Opt-in endurance mode: accept serial rooms while supervised, never infer set IDs.
let tick=0;
const endurance=new TrialGuard(()=>tick,true);
endurance.begin();endurance.logged=true;endurance.pendingTeam='packed';
endurance.observe(paused+'\n'+nullGames);endurance.uploaded();
assert(!endurance.needsCancel,'initial owner pause is not a stop request');
endurance.observe(unpaused);
for(const id of [room,other,third]){
 assert(endurance.observe(id+init));
 assert(!endurance.needsCancel,'no automatic cancellation at first or subsequent room');
 endurance.observe(id+win);
 endurance.observe(nullGames);
 assert(!endurance.drained(),'empty queue alone does not establish owner pause/drain');
}
const fourth='>battle-gen9championsvgc2026regmdots-100';
endurance.observe(fourth+init);
assert.throws(()=>endurance.observe(room.replace('-1','-101')+init),/Another Arena battle/);
endurance.observe(paused);
assert(endurance.needsCancel,'owner pause latches stop new work');
endurance.requestedCancel();
endurance.observe(CANCEL_NOTICE+'\n'+active);
endurance.observe(fourth+win);
const fifth='>battle-gen9championsvgc2026regmdots-101';
endurance.observe(fifth+init);endurance.observe(fifth+win);
endurance.observe(nullGames);
assert(endurance.drained());
assert.equal(endurance.terminalCount,5);
endurance.observe(unpaused);assert(!endurance.drained());
endurance.observe(paused+'\n'+noGames);assert(endurance.drained());
endurance.begin();endurance.logged=true;endurance.reconnectUploaded();
assert(endurance.needsCancel,'reconnect must never resume new work');
endurance.requestedCancel();endurance.observe(CANCEL_NOTICE+'\n'+paused+'\n'+noGames);
assert(endurance.drained());
tick=0;
const limit=new TrialGuard(()=>tick,true);
limit.begin();limit.logged=true;limit.pendingTeam='packed';
limit.observe(paused+'\n'+noGames);limit.uploaded();limit.observe(unpaused);
limit.observe(room+init);
tick=299999;assert(!limit.needsCancel);
tick=300000;assert(limit.needsCancel,'five-minute admission cap');
limit.requestedCancel();
limit.observe(CANCEL_NOTICE+'\n'+active);limit.observe(room+win);
limit.observe(nullGames);assert(!limit.drained(),'requires owner pause even after cancel');
limit.observe(paused+'\n'+nullGames);assert(limit.drained());
const interrupted=new TrialGuard(()=>0,true);
interrupted.begin();interrupted.logged=true;interrupted.pendingTeam='packed';
interrupted.observe(paused+'\n'+noGames);interrupted.uploaded();interrupted.observe(unpaused);
interrupted.observe(room+init);
interrupted.begin();interrupted.logged=true;interrupted.reconnectUploaded();
assert(interrupted.needsCancel,'mid-game reconnect only drains');
const noStart=new TrialGuard(()=>0,true);
noStart.begin();noStart.logged=true;noStart.pendingTeam='packed';
noStart.observe(paused+'\n'+noGames);noStart.uploaded();noStart.observe(unpaused);noStart.observe(paused);
assert(noStart.needsCancel);assert.throws(()=>noStart.begin(),/Fresh supervised start required/);
console.log(JSON.stringify({pass:true,scope:'bounded supervised consecutive serial rooms; owner pause, five-minute admission cap, immutable fixture and drain-only reconnect'}));

function extendedSession(){
 tick=0;
 const guard=new TrialGuard(()=>tick,'consecutive-30');
 assert.equal(guard.remaining,120000);
 tick=35000;
 guard.begin();guard.logged=true;guard.pendingTeam='packed';
 guard.observe(paused+'\n'+noGames);guard.uploaded();guard.observe(unpaused);
 guard.observe(room+init);
 return guard;
}
const extended=extendedSession();
tick+=1799999;
assert(!extended.needsCancel);
tick++;
assert(extended.needsCancel);
assert.equal(extended.remaining,600000);
extended.requestedCancel();
extended.observe(CANCEL_NOTICE+'\n'+active);
extended.observe(room+win);
extended.observe(noGames);
assert(!extended.drained());
extended.observe(paused+'\n'+noGames);
assert(extended.drained());
tick+=600000;
assert(!extended.canConnect && !extended.drained());

const earlyPause=extendedSession();
earlyPause.observe(paused);
assert(earlyPause.needsCancel);
const interruptedLong=extendedSession();
tick+=610000;
interruptedLong.begin();interruptedLong.logged=true;interruptedLong.reconnectUploaded();
assert(interruptedLong.needsCancel);
assert.equal(interruptedLong.remaining,1790000);
console.log('Extended laptop timer, early pause and drain-only reconnect passed');
