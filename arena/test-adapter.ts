import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {makePlayer} from '../src/engine/players.ts';
import {Room,Router} from './arena_state_adapter.ts';
import {buildView} from '../src/engine/view.ts';
import {jointActions,encodeJoint} from '../src/engine/policy/actions.ts';
const team=importTeam(fs.readFileSync('../arena/chimera-control.txt','utf8'));
assert(validateTeam(team).ok);
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
const sheet=packTeam(team.map(s=>({...s,evs:{...zero}})));
const dex=loadDex();
const prefix='battle-gen9championsvgc2026regmdots-';
const name=prefix+'native-1',other=prefix+'native-2';
const make=(room:string)=>{const a=makePlayer({type:'heuristic'},dex,42);return new Room(room,team,a.assume,a.player)};
const router=new Router(make);
const send=(room:string,...lines:string[])=>router.feed('>'+room+'\n'+lines.join('\n'));
const battle=new PS.Battle({formatid:FORMAT_ID,seed:[12,34,56,78]});
battle.setPlayer('p1',{name:'ours',team});battle.setPlayer('p2',{name:'opponent',team});
const request=(rq:any,n:number)=>'|request|'+JSON.stringify({...rq,rqid:n});
const preview=battle.getSide('p1').activeRequest;
assert(preview.teamPreview,'Native preview absent');
const opening=['|init|battle','|showteam|p1|'+sheet,'|showteam|p2|'+sheet];
assert.equal(send(name,...opening).length,0);
const [pick]=send(name,request(preview,1));
assert(pick.startsWith(name+'|/choose team ')&&pick.endsWith('|1'));
assert.equal(router.rooms.get(name)!.publicDecision().choiceSubmission,'queued-locally');
assert.equal(router.rooms.get(name)!.publicDecision().serverAcknowledgement,'unknown');
const selection=pick.split('|')[1].slice('/choose '.length);
assert.equal(send(name,request(preview,1)).length,0,'Duplicate request sent');
assert.equal(send(other,...opening,request(preview,1)).length,1,'Independent room missing');
assert(battle.choose('p1',selection),'Native preview rejected');
assert(battle.choose('p2','team 1234'),'Opponent preview rejected');
const switches=[];
for(const sid of ['p1','p2'])for(const p of battle.getSide(sid).active){
 if(!p)continue;
 const detail=p.species.name+', L50';
 const condition=sid==='p1'?p.hp+'/'+p.maxhp:Math.ceil(p.hp/p.maxhp*100)+'/100';
 switches.push('|switch|'+sid+String.fromCharCode(97+p.position)+': '+p.name+'|'+detail+'|'+condition);
}
assert.equal(send(name,...switches,'|turn|1').length,0);
const req=battle.getSide('p1').activeRequest;
assert(req.active?.length===2,'Native turn request missing');
// Arena 1209858: public targeted negative-stage reset, followed by a native
// legal turn request. Synthetic mixed stages exercise all seven stage keys.
const resetRoom=router.rooms.get(name)!;
const resetTarget=[...resetRoom.seen.values()].find(x=>x.key.startsWith('p2:'))!;
const resetOther=[...resetRoom.seen.values()].find(x=>x.key!==resetTarget.key)!;
const resetRef='p2'+String.fromCharCode(97+resetTarget.position)+': '+resetTarget.key.slice(3);
const otherRef=resetOther.key.slice(0,2)+String.fromCharCode(97+resetOther.position)+': '+resetOther.key.slice(3);
for(const [stat,value] of Object.entries({atk:-2,def:2,spa:0,spd:-1,spe:6,accuracy:-6,evasion:3}))
 send(name,'|-setboost|'+resetRef+'|'+stat+'|'+value);
send(name,'|-unboost|'+otherRef+'|spe|2','|-clearnegativeboost|'+resetRef+'|[from] item: White Herb');
assert.deepEqual(resetTarget.boosts,{atk:0,def:2,spa:0,spd:0,spe:6,accuracy:0,evasion:3});
assert.equal(resetOther.boosts.spe,-2,'Unrelated Pokemon must retain stages');
send(name,'|-clearnegativeboost|'+resetRef);
assert.deepEqual(resetTarget.boosts,{atk:0,def:2,spa:0,spd:0,spe:6,accuracy:0,evasion:3},'Repeated reset is idempotent');
assert.equal(resetRoom.issues.size,0);
assert(!resetRoom.publicDecision().unhandledTags.includes('-clearnegativeboost'));
const [move]=send(name,request(req,2));
assert(move&&move.endsWith('|2'),'No move response');
const choice=move.split('|')[1].slice('/choose '.length);
assert(battle.choose('p1',choice),'Native simulator rejected adapter decision');
assert.equal(send(name,request(req,2)).length,0);
assert.equal(send(name,'|request|null').length,0);
const m=router.rooms.get(name)!;
const foe=[...m.seen.values()].find(x=>x.key.startsWith('p2:'))!;
const ref='p2'+String.fromCharCode(97+foe.position)+': '+foe.key.slice(3);
send(name,'|-boost|'+ref+'|atk|2','|-status|'+ref+'|brn','|-weather|RainDance','|-fieldstart|move: Trick Room','|-sidestart|p2: opponent|move: Tailwind');
assert.equal(foe.boosts.atk,2);assert.equal(foe.status,'brn');assert.equal(m.field.weather,'raindance');assert.equal(m.field.trickRoom,5);assert.equal(m.conditions.p2.tailwind,4);
send(name,'|turn|2');assert.equal(m.field.trickRoom,4);assert.equal(m.conditions.p2.tailwind,3);
assert.deepEqual(m.sheets.get('p2')![0].evs,zero);
assert.equal(m.seen.size,4,'Unrevealed bench leaked');
const publicState=m.publicDecision();
const native=buildView(battle,'p1');
assert.deepEqual(publicState.visible.filter(mon=>mon.side==='p2').map(mon=>mon.species).sort(),
 native.opp.mons.filter(mon=>mon.active).map(mon=>mon.species).sort());
assert.deepEqual(publicState.durations['field:weather'],{min:4,max:7});
assert.deepEqual(publicState.durations['field:trickroom'],{min:4,max:4});
const own=[...m.seen.values()].find(x=>x.key.startsWith('p1:'))!;
const ownRef='p1'+String.fromCharCode(97+own.position)+': '+own.key.slice(3);
send(name,'|-item|'+ref+'|Damp Rock','|-item|'+ownRef+'|Choice Scarf',
 '|-weather|RainDance|[from] ability: Drizzle|[of] '+ref);
assert.deepEqual(m.publicDecision().durations['field:weather'],{min:8,max:8});
assert.equal(m.publicDecision().visible.find(mon=>mon.side==='p2'&&mon.position===foe.position)!.item,'damprock');
send(name,'|-enditem|'+ref+'|Damp Rock','|-weather|RainDance|[upkeep]');
assert.deepEqual(m.publicDecision().durations['field:weather'],{min:8,max:8},'losing the item after setup cannot shorten weather');
send(name,'|-weather|none','|-mystery-state|'+ref);
assert.equal(m.publicDecision().durations['field:weather'],undefined);
assert(m.publicDecision().unhandledTags.includes('-mystery-state'));
assert.equal(send(other,...opening,request(preview,1)).length,1,'reconnect rebuild permits a pending request once');
assert.equal(send(other,request(preview,1)).length,0,'reconnect request retry duplicated');
// A reset for an unknown target must not silently permit a decision.
const badReset=make(prefix+'bad-reset');
badReset.ingest('|-clearnegativeboost|p2a: unknown');
badReset.ingest(request(req,91));
assert.throws(()=>badReset.decide(),/invalid-clearnegativeboost-target/);
console.log(JSON.stringify({status:'PASS',test:'arena-1209858-negative-stage-reset',scope:'synthetic public mixed stages, preserved unrelated target, native legal request, invalid target fails closed'}));
send(name,'|-transform|'+ref+'|p1a: whatever');
assert.throws(()=>send(name,request(req,3)),/Unsupported transition/);
send(other,'|win|ours');assert(!router.rooms.has(other));
assert.equal(send('battle-otherformat-1',...opening).length,0);
console.log(JSON.stringify({status:'PASS',nativePreview:selection,nativeChoice:choice,tests:['native simulator accepts preview and first turn choice','room isolation','request id deduplication','wait and null requests','public boosts/status/field durations','unrevealed bench and opponent stat points hidden','unsupported transition blocked','terminal cleanup','wrong format ignored'],scope:'offline synthetic public switch fixture; not a live replay or full battle certification'}));

 // Regression derived from Arena battle 1203434, turn 10 -> 11. Public
 // species and nickname are exact; the missing private request is reconstructed
 // from a native request, not presented as the original live request.
 const commander=importTeam(fs.readFileSync('../arena/commander-control.txt','utf8')).map(s=>({...s,name:s.species}));
 assert(validateTeam(commander).ok);
 const liveCase=new PS.Battle({formatid:FORMAT_ID,seed:[21,43,65,87]});
 liveCase.setPlayer('p1',{name:'ours',team:commander});
 liveCase.setPlayer('p2',{name:'opponent',team});
 assert(liveCase.choose('p1','team 5231'));
 assert(liveCase.choose('p2','team 1234'));
 const baseRequest=liveCase.getSide('p1').activeRequest;
 assert.equal(baseRequest.active.length,2);
 assert.equal(baseRequest.side.pokemon[1].details.split(',')[0],'Tatsugiri-Droopy');
 const megaRequest=JSON.parse(JSON.stringify(baseRequest));
 megaRequest.rqid=25;
 const t=megaRequest.side.pokemon[1];
 t.ident='p1: Tatsugiri';
 t.details='Tatsugiri-Droopy-Mega, L50, M';
 t.ability='specialorder';
 megaRequest.active[1].canMegaEvo=false;
 let identityChecked=false;
 const identityRoom=new Room(prefix+'reina-1203434-transition',commander,undefined,{
  choose(view:any){
   const tatsu=view.me.mons[1];
   assert.equal(tatsu.set.species,'Tatsugiri-Droopy');
   assert.equal(tatsu.species,'Tatsugiri-Droopy-Mega');
   assert(tatsu.isMega);
   assert.equal(tatsu.boosts.spa,1);
   assert.equal(tatsu.ability,'specialorder');
   identityChecked=true;
   const legal=jointActions(view);
   assert(legal.length>0);
   return encodeJoint(legal[0]);
  }
 },true);
 for(const [sid,sets] of [['p1',commander],['p2',team]] as const)
  identityRoom.ingest('|showteam|'+sid+'|'+packTeam(sets.map(s=>({...s,evs:{...zero}}))));
 const g=megaRequest.side.pokemon[0];
 for(const line of [
  '|switch|p1a: '+g.ident.split(': ')[1]+'|'+g.details+'|'+g.condition,
  '|switch|p1b: Tatsugiri|Tatsugiri-Droopy, L50, M|100/100',
  '|switch|p2a: '+team[0].species+'|'+team[0].species+', L50|100/100',
  '|switch|p2b: '+team[1].species+'|'+team[1].species+', L50|100/100',
  '|turn|10',
  '|detailschange|p1b: Tatsugiri|Tatsugiri-Droopy-Mega, L50, M',
  '|-mega|p1b: Tatsugiri|Tatsugiri|Tatsugirinite',
  '|-ability|p1b: Tatsugiri|Special Order|boost',
  '|-boost|p1b: Tatsugiri|spa|1',
  '|turn|11',
  request(megaRequest,25)
 ])identityRoom.ingest(line);
 assert(identityRoom.decide()?.endsWith('|25'));
 assert(identityChecked,'Reconstructed live Mega identity did not reach policy');
 assert.equal(identityRoom.decide(),null);
 // Do not permit an unobserved different Mega form to borrow the old set.
 const wrong=JSON.parse(JSON.stringify(megaRequest));
 wrong.side.pokemon[1].details='Tatsugiri-Stretchy-Mega, L50, M';
 identityRoom.ingest(request(wrong,26));
 assert.throws(()=>identityRoom.decide(),/Own request not matched to team/);
 console.log(JSON.stringify({status:'PASS',test:'arena-1203434-mega-identity',scope:'reconstructed private request using actual public alias and form; original assertion not available'}));
