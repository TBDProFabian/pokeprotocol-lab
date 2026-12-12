import assert from 'node:assert/strict';
import {TrialGuard} from './arena_supervised_trial.ts';

const paused="|popup|This bot's owner paused it: the arena starts nothing new for it until they resume it from their account. It plays what it is playing, and the rest of any best-of set it is in.";
const unpaused='|popup|Your owner has unpaused this bot';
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
assert.throws(()=>g.observe(other+init),/different battle/);

g.begin();g.pendingTeam='packed';
assert.throws(()=>g.observe(room+init),/before authorization/);
g.logged=true;
assert.throws(()=>g.observe(other+init),/before authorization/);
assert(g.observe(room+init),'authenticated reconnect may drain the admitted room');
g.observe(paused+'\n'+noGames);
assert(!g.authorizeTeam(),'reconnect cannot upload another team');
assert(!g.drained(),'an empty search snapshot cannot close an unterminated room');
g.observe(room+win);
assert.equal(g.observe(room+win),false);
assert.equal(g.terminalCount,1);
assert(!g.drained(),'terminal requires a fresh empty search snapshot');
for(const malformed of ['{"games":[]}','{}','{','null','{"games":false}','{"games":0}','{"games":""}']){
 assert.throws(()=>g.observe('|updatesearch|'+malformed));
 assert(!g.drained());
}
g.observe(active+'\n'+noGames);
assert(!g.drained());
g.observe(active+'\n'+nullGames);
assert(!g.drained());
g.observe(nullGames);
assert(g.drained());
g.observe(unpaused);
assert(!g.drained());
assert.throws(()=>g.observe('>battle-other-1'+init),/Unexpected ladder/);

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
deadline.begin();deadline.logged=true;
time=900000;
assert(!deadline.canConnect);
assert.throws(()=>deadline.observe(room+init),/deadline/);
console.log(JSON.stringify({pass:true,scope:'offline one-room admission, pause, reconnect drain, terminal dedupe and monotonic budgets'}));
