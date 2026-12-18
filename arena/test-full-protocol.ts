// End-to-end offline test: only native public log and our side's request feed the adapter.
// Private native state is used solely for oracle assertions and opponent simulation.
import {fingerprint} from '../../arena/roster.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {makePlayer} from '../src/engine/players.ts';
import {buildView} from '../src/engine/view.ts';
import {Room,Router} from './arena_state_adapter.ts';
const dex=loadDex();
const chimera=importTeam(fs.readFileSync('../arena/chimera-control.txt','utf8'));
const commander=importTeam(fs.readFileSync('../arena/commander-control.txt','utf8'));
for(const t of [chimera,commander])assert(validateTeam(t).ok,JSON.stringify(validateTeam(t).problems));
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
const ots=t=>packTeam(t.map(s=>({...s,evs:{...zero}})));
const cases=[...Array.from({length:4},(_,i)=>({name:'chimera-mirror-'+i,ours:chimera,foe:chimera,force:false,side:i%2?'p2':'p1'})),...Array.from({length:8},(_,i)=>({name:'commander-'+i,ours:i%2?chimera:commander,foe:i%2?commander:chimera,force:i<4,side:i%3?'p1':'p2'}))];
const results=[];
for(const [i,c] of cases.entries()){
 let n=0,decisions=0,forcedSwitches=0,megaEvents=0,commanderEvents=0,turn=0,cursor=0;
 const seenTags=new Set<string>(),trace=[];
 try{
  const b=new PS.Battle({formatid:FORMAT_ID,seed:[123+i,44+i,56+i,78+i]});
  const ourSide=c.side,other=ourSide==='p1'?'p2':'p1';
  const teams={[ourSide]:c.ours,[other]:c.foe};
  for(const sid of ['p1','p2'])b.setPlayer(sid,{name:sid,team:teams[sid]});
  const a=makePlayer({type:'heuristic'},dex,400+i),f=makePlayer({type:'heuristic'},dex,800+i);
  const player=c.force&&c.ours===commander?{preview:()=> 'team 1234',choose:v=>a.player.choose(v)}:a.player;
  const room=new Room('battle-gen9championsvgc2026regmdots-test-'+i,c.ours,a.assume,player,true);
  // Native simulator format may not send OTS automatically; supply same six public sets with hidden SP stripped.
  for(const sid of ['p1','p2'])room.ingest('|showteam|'+sid+'|'+ots(teams[sid]));
  const flush=()=>{
   while(cursor<b.log.length){
    let line=b.log[cursor++];
    if(line.startsWith('|split|')){
     const owner=line.split('|')[2];
     assert(cursor+1<b.log.length,'truncated split');
     const own=b.log[cursor++],pub=b.log[cursor++];
     line=owner===ourSide?own:pub;
    }
    if(!line)continue;
    const tag=line.split('|')[1];seenTags.add(tag);trace.push(line);
    if(tag==='-mega')megaEvents++;
    if(/\|(?:-activate|-start)\|.*Commander/i.test(line))commanderEvents++;
    room.ingest(line);
   }
  };
  for(let guard=0;guard<800&&!b.ended;guard++){
   let progressed=false;turn=b.turn;
   for(const sid of [ourSide,other]){
    if(b.ended)break;
    flush();
    const side=b.getSide(sid),req=side.activeRequest;
    if(!req||req.wait||side.isChoiceDone())continue;
    let choice;
    if(sid===ourSide){
     // Observe only the request owned by this side.
     room.ingest('|request|'+JSON.stringify({...req,rqid:++n}));
     const cmd=room.decide();assert(cmd,'adapter returned no choice');
     choice=cmd.split('|')[1].slice('/choose '.length);
     assert(cmd.endsWith('|'+n),'request ID mismatch');
     decisions++;if(req.forceSwitch)forcedSwitches++;
     assert.equal(room.decide(),null,'duplicate request decision');
    }else if(req.teamPreview){
     choice=c.force&&c.foe===commander?'team 1234':f.player.preview({side:sid,myTeam:c.foe,oppTeam:c.ours.map(s=>({...s,evs:{...zero}}))});
    }else choice=f.player.choose(buildView(b,sid,f.assume));
    assert(b.choose(sid,choice),'native rejection '+sid+' '+choice);
    progressed=true;
   }
   assert(progressed||b.ended,'stalled simulator');
  }
  flush();assert(b.ended,'battle failed to finish');assert(room.ended,'adapter did not receive terminal event');
  const observation=room.publicBattleObservation();
  assert.equal(observation.ownSide,ourSide);
  assert(observation.rosterFingerprint);
  assert.equal(observation.rosterFingerprint,fingerprint(c.foe));
  assert.equal(observation.previewObserved,true);
  assert.equal(observation.turns,b.turn);
  assert.equal(observation.truncated,false);
  for(const sid of ['p1','p2']){
   assert.equal(observation.openings[sid].length,2);
   assert.deepEqual(observation.openings[sid].map(e=>e.position).sort(),[0,1]);
   const leadSpecies=observation.openings[sid].map(e=>e.species);
   assert(leadSpecies.every(sp=>teams[sid].some(mon=>mon.species===sp)));
   assert(observation.events.some(e=>e.side===sid&&e.event==='move'));
  }
  const observedCommander=observation.events.filter(e=>e.event==='commander').length;
  if(commanderEvents)assert(observedCommander>0,'missing observed Commander activation');
  assert(observation.events.every(e=>Object.keys(e).every(k=>['turn','side','position','species','event','move'].includes(k))));
  results.push({name:c.name,pass:true,turns:b.turn,decisions,forcedSwitches,megaEvents,commanderEvents,tags:[...seenTags],observedEvents:observation.events.length,observedCommander});
 }catch(e){
  results.push({name:c.name,pass:false,turn,decisions,forcedSwitches,megaEvents,commanderEvents,error:String(e),tags:[...seenTags],lastPublicLines:trace.slice(-20)});
 }
}
const ok=results.filter(x=>x.pass);
const receipt={scope:'offline native full-game protocol pilot; not live certification',games:results.length,completed:ok.length,decisions:ok.reduce((s,x)=>s+x.decisions,0),forcedSwitches:ok.reduce((s,x)=>s+x.forcedSwitches,0),megaEvents:ok.reduce((s,x)=>s+x.megaEvents,0),commanderEvents:ok.reduce((s,x)=>s+x.commanderEvents,0),results};
fs.mkdirSync('../reports/arena',{recursive:true});
fs.writeFileSync('../reports/arena/full-protocol.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
assert.equal(ok.length,cases.length,'full protocol pilot failed');
assert(receipt.forcedSwitches>0&&receipt.megaEvents>0&&receipt.commanderEvents>0,'mechanics coverage missing');

// Router retains only the current terminal summary, including on partial history.
const partialRoom='>battle-gen9championsvgc2026regmdots-partial';
const partialRouter=new Router(name=>{const a=makePlayer({type:'heuristic'},dex,901);return new Room(name,chimera,a.assume,a.player);});
partialRouter.feed(partialRoom+'\n|init|battle\n|showteam|p1|'+ots(chimera)+'\n|switch|p1a: PrivateNickname|'+chimera[0].species+', L50|100/100');
partialRouter.feed(partialRoom+'\n|win|PrivateWinner');
const partial=partialRouter.lastTerminalObservation;
assert(partial);
assert.equal(partial.previewObserved,false);
assert.equal(partial.ownSide,null);
assert.equal(partial.rosterFingerprint,undefined);
assert.equal(partial.openings.p1[0].species,chimera[0].species);
assert(!JSON.stringify(partial).includes('Private'));
assert.equal(partialRouter.rooms.size,0);
partialRouter.feed('>battle-gen9championsvgc2026regmdots-next\n|init|battle');
assert.equal(partialRouter.lastTerminalObservation,null);
