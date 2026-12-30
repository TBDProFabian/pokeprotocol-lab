import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {FORMAT_ID} from '../../champions-lab/src/engine/pins.ts';
import {seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {slotActions} from '../../champions-lab/src/engine/policy/actions.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {roleValue as legacy} from '../matchup-role-value/value.mjs';
import {roleValue} from './value.mjs';
import {propose} from './search.mjs';
import {projection,stable} from '../public-lookahead/search.mjs';
const dex=loadDex(),team=importTeam(fs.readFileSync('research/offline/weekend-seed.txt','utf8'));
const dir='research/decision-memory-expansion/receipts/52604597497/';
const receipt=JSON.parse(fs.readFileSync(dir+'receipt.json','utf8'));
const bytes=gunzipSync(Buffer.from(fs.readFileSync(dir+'panel.json.gz.b64','utf8').trim(),'base64'));
assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.originalMembers['panel.json']);
const enemy=JSON.parse(bytes).training.find(r=>r.id===1096).team;
assert(validateTeam(team).ok&&validateTeam(enemy).ok);
const agent=makePlayer({type:'heuristic',temperature:0},dex,1);
const other=s=>s==='p1'?'p2':'p1';
function start(s,selected='3512',seed='commander-fixture',change=false){
 const b=new PS.Battle({formatid:FORMAT_ID,seed:seedFrom(seed)}),command=structuredClone(enemy);
 if(change)command[2].evs={hp:32,atk:0,def:17,spa:0,spd:17,spe:0};
 for(const id of ['p1','p2'])b.setPlayer(id,{name:id,team:structuredClone(id===s?command:team)});
 for(const id of ['p1','p2'])assert(b.choose(id,id===s?'team '+selected:'team 4512'));
 assert.equal(b.turn,1);return b;
}
function assertSymmetric(b,s){
 const a=roleValue(b,s,dex),c=roleValue(b,other(s),dex);
 assert(Math.abs(a.role+c.role)<1e-5&&Math.abs(a.coverageDelta+c.coverageDelta)<1e-5,JSON.stringify({a,c}));
 return a;
}
function ordinary(b,s){
 const old=legacy(b,s,dex),fresh=roleValue(b,s,dex),{availability,...rest}=fresh;
 assert.deepEqual(rest,old,'unrelated role calculation changed');
 assert.equal(availability.own.latent.length,0);assert.equal(availability.opponent.latent.length,0);return fresh;
}
const states=[];
for(const s of ['p1','p2']){
 const regular=start(s,'3651','ordinary-'+s);
 const ordinaryValue=ordinary(regular,s);
 assert.equal(ordinaryValue.availability.own.alive,4);
 const b=start(s),v=buildView(b,s,agent.assume),host=b.getSide(s).active[0],passenger=b.getSide(s).active[1];
 assert(host.volatiles.commanded&&passenger.volatiles.commanding);
 assert.equal(host.species.name,'Dondozo');assert.match(passenger.species.name,/^Tatsugiri/);
 assert(['atk','def','spa','spd','spe'].every(x=>host.boosts[x]===2),JSON.stringify(host.boosts));
 const choices=slotActions(v);assert(choices[1].length===1&&choices[1][0].kind==='pass');
 const opponentChoices=slotActions(buildView(b,other(s),agent.assume));
 assert(opponentChoices.flat().filter(x=>x.kind==='move'&&x.target>0).every(x=>x.target!==2),'passenger appears as legal targeted move');
 assert.throws(()=>legacy(b,s,dex),/unsupported role state/);
 const active=assertSymmetric(b,s);
 assert.equal(active.availability.own.alive,4);assert.equal(active.availability.own.available.length,3);
 assert.equal(active.availability.own.latent[0].species,passenger.species.name);
 assert.equal(active.opponent.answers.length,3);
 assert(active.own.answers.every(x=>x.best.species!==passenger.species.name&&x.backup.species!==passenger.species.name));
 const reset=start(s,'3512','reset-'+s);
 // Controlled synthetic fixture: use the native boost-clear operation, not
 // a simulated game outcome, to verify Haze-like removal does not release.
 reset.getSide(s).active[0].clearBoosts();
 assert(['atk','def','spa','spd','spe'].every(x=>reset.getSide(s).active[0].boosts[x]===0));
 const cleared=assertSymmetric(reset,s);assert.equal(cleared.availability.own.latent.length,1);
 // Controlled HP fixture; knockout and release themselves must be
 // executed by a legal native turn, not by manually clearing volatiles.
 host.hp=1;
 for(const id of ['p1','p2'])assert(b.choose(id,id===s?'move 3 1, pass':'move 2 1, move 4'));
 assert(host.fainted,'Dondozo did not faint in the native release fixture');
 for(let guard=0;guard<8&&!b.ended&&b.turn<2;guard++){
  let moved=false;
  for(const id of ['p1','p2']){
   const side=b.getSide(id),req=side.activeRequest;
   if(!req||req.wait||side.isChoiceDone()||!req.forceSwitch)continue;
   const choice=agent.player.choose(buildView(b,id,agent.assume));
   assert(b.choose(id,choice));moved=true;
  }
  if(!moved)break;
 }
 assert(!b.ended&&b.turn===2,'release did not reach next request');
 assert(!passenger.volatiles.commanding,'native engine did not release passenger');
 const released=ordinary(b,s);assert.equal(released.availability.own.alive,3);
 assert(released.availability.own.available.some(x=>x.species===passenger.species.name));
 assert.equal(released.availability.own.latent.length,0);
 const rp=buildView(b,s,agent.assume).me.mons.find(x=>x.species===passenger.species.name);assert(rp.active);
 assert(slotActions(buildView(b,s,agent.assume))[rp.position].some(x=>x.kind==='move'),'released passenger has no native move');
 states.push({side:s,ordinary:ordinaryValue,commanded:active,boostCleared:cleared,hostFainted:released,releaseVerified:true});
}
const a=start('p2','3512','hidden-a'),b=start('p2','3546','hidden-b',true);
const va=buildView(a,'p1',agent.assume),vb=buildView(b,'p1',agent.assume);
assert.equal(stable(projection(va)),stable(projection(vb)),'different hidden reserves/SP changed public root');
const baseline=agent.player.choose(va),first=propose(va,baseline,dex),second=propose(vb,baseline,dex);
assert.deepEqual(first,second,'coupled-state search depended on hidden selection or spread');
const result={passed:true,states,publicCommanderInvariance:true,commanderSearchStatus:first.reason,commanderSearchBranches:first.traces?.length??0,commanderSearchError:first.error??null,
 scope:'Synthetic native lifecycle fixtures. HP and boost-reset are deliberate fixture setup. Actual knockout and release are native legal actions; no live policy changes.'};
fs.mkdirSync('reports/actor-dependency',{recursive:true});fs.writeFileSync('reports/actor-dependency/fixture.json',JSON.stringify(result)+'\n',{flag:'wx'});
console.log('ACTOR_FIXTURE',JSON.stringify({passed:result.passed,sides:states.map(s=>s.side),commanded:states.map(s=>s.commanded.availability.own),released:states.map(s=>s.hostFainted.availability.own),publicCommanderInvariance:true,commanderSearchStatus:result.commanderSearchStatus,commanderSearchBranches:result.commanderSearchBranches,commanderSearchError:result.commanderSearchError}));
