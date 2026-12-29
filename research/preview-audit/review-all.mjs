import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as baseline,unitOf} from '../../champions-lab/src/engine/policy/preview.ts';
import {analyzePreview as candidate} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {hash} from '../offline/core.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const out='reports/preview-audit/';
const save=(n,x)=>fs.writeFileSync(out+n+'.json',JSON.stringify(x)+'\n',{flag:'wx'});
const print=(s,x)=>console.log('PREVIEW AUDIT',s,JSON.stringify(x));
const input=json('research/preview-audit/fixtures.json');
const fullGate=process.env.POKEPROTOCOL_PREVIEW_GATE_ALL==='1';
assert.equal(input.sourceRun,52420856577);
assert.equal(input.sourceArtifactSha256,'e2842fe325bd15c4a60a5cf82c5fac692130856e48031c3f472b2b99a8fc9bbc');
const cert=json('reports/md/migration-certification.json');
assert(cert.passed && cert.format==='gen9championsvgc2026regmd');
const dex=loadDex(),d=json('data/md/dex.json'),ix=new Map(d.species.map(s=>[s.id,s]));
const base=s=>{
 let k=key(s.species);
 for(const [prefix,suffix] of [['alolan','alola'],['hisuian','hisui'],['galarian','galar'],['paldean','paldea']]){
  if(k.startsWith(prefix)&&ix.has(k.slice(prefix.length)+suffix)){k=k.slice(prefix.length)+suffix;break;}
 }
 return ix.get(k).baseSpecies;
};
const field=weekendField(validateTeam,base),foes=new Map(field.test.map(x=>[x.id,x]));
const team=importTeam(read('research/offline/weekend-seed.txt'));
assert.equal(hash(exportTeam(team)),input.candidateHash);assert(validateTeam(team).ok);
const zeros=t=>t.map(s=>({...s,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}}));
const oppSide=s=>s==='p1'?'p2':'p1';
const names=(t,inds)=>inds.map(i=>t[i].species);
const pair=(t,inds)=>names(t,inds.slice(0,2)).sort().join('+');
const eqFour=(a,b)=>a.slice().sort().join()===b.slice().sort().join();
const decode=s=>s.slice(5).split('').map(d=>Number(d)-1);
const serialize=a=>({chosen:a.chosen,mega:a.chosenMega,value:a.value,leadScores:a.leadScores});
function baselineBreakdown(a,opp){
 const them=opp.map(s=>unitOf(dex,s,true));
 return a.leadScores.map(entry=>{
  let role=0,parts={};
  for(const i of entry.pair){
   const u=unitOf(dex,team[i],false,i===a.chosenMega);
   const p={};
   for(const [tag,value] of [['fakeout',0.3],['tailwind',0.25],['trickroom',0.2],['redirect',0.1],['intimidate',them.some(t=>t.tags.has('defiant'))?-0.15:0.1],['lastrespects',-0.45],['spreader',0.08]])if(u.tags.has(tag))p[tag]=value;
   role+=Object.values(p).reduce((s,v)=>s+v,0);parts[u.species]=p;
  }
  const us=entry.pair.map(i=>unitOf(dex,team[i],false,i===a.chosenMega));
  const shared=Object.keys(dex.data.typeChart).filter(t=>us.every(u=>dex.effectiveness(t,u.types)>1)).length;
  const sharedPenalty=-0.04*shared;
  return {...entry,names:names(team,entry.pair),role,parts,sharedPenalty,matchup:entry.score-role-sharedPenalty};
 });
}
assert.equal(input.rows.length,200);assert.equal(input.rows.filter(r=>r.win).length,132);
assert.equal(new Set(input.rows.map(r=>seedFrom(r.seed).join())).size,200);
assert.equal(input.replaySeeds.length,32);
assert.equal(new Set(input.replaySeeds).size,32);
const records=[],bySeed=new Map();
for(const old of input.rows){
 const foe=foes.get(old.foe);assert(foe);
 const info={side:old.side,myTeam:team,oppTeam:zeros(foe.team)};
 const u=rng(hash32(old.seed+'us'))();
 const b=baseline(dex,info,u),c=candidate(dex,info,u);
 const enemy=baseline(dex,{side:oppSide(old.side),myTeam:foe.team,oppTeam:zeros(team)},rng(hash32(old.seed+'them'))());
 assert.deepEqual(b.chosen,old.own,'original own opening failed reproduction: '+old.seed);
 assert.deepEqual(enemy.chosen,old.opp,'original opposing opening failed reproduction: '+old.seed);
 assert(eqFour(b.chosen,c.chosen),'candidate changed bring-four');
 assert.equal(b.chosenMega,c.chosenMega,'candidate changed Mega route');
 assert.deepEqual(b.myStrategy,c.myStrategy);
 assert.deepEqual(b.oppStrategy,c.oppStrategy);
 assert.equal(b.value,c.value);
 assert.equal(c.leadScores.length,6);
 const record={...old,oldLead:pair(team,b.chosen),newLead:pair(team,c.chosen),opposingLead:pair(foe.team,old.opp),baseline:serialize(b),candidate:serialize(c),breakdown:baselineBreakdown(b,info.oppTeam)};
 records.push(record);bySeed.set(old.seed,record);
}
save('scores',{fieldDigest:WEEKEND_DIGEST,candidateHash:input.candidateHash,sourceRun:input.sourceRun,records});
const changed=records.filter(r=>r.oldLead!==r.newLead);
const stats={originalSelectionsVerified:records.length,originalOpposingSelectionsVerified:records.length,changed:changed.length,changedFromLoss:changed.filter(r=>!r.win).length,changedFromWin:changed.filter(r=>r.win).length,replays:input.replaySeeds.length};
print('SCORES',stats);
for(const r of records.filter(r=>r.foe===1066))print('GHOLDENGO', {seed:r.seed,old:r.oldLead,new:r.newLead,oldScores:r.breakdown.map(x=>({names:x.names,score:x.score,roles:x.role,matchup:x.matchup,sharedPenalty:x.sharedPenalty})),newScores:r.candidate.leadScores.map(x=>({names:names(team,x.pair),score:x.score}))});
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
function replay(record,change){
 const foe=foes.get(record.foe);
 const us=makePlayer({type:'heuristic'},dex,hash32(record.seed+'us'));
 const them=makePlayer({type:'heuristic'},dex,hash32(record.seed+'them'));
 if(change){
  const old=us.player.preview.bind(us.player);
  us.player.preview=info=>{
   // Consume exactly the same policy RNG draw as an ordinary preview.
   assert.deepEqual(decode(old(info)),record.own);
   return 'team '+record.candidate.chosen.map(i=>i+1).join('');
  };
 }
 const flip=record.side==='p2',side=record.side,other=oppSide(side),agents=flip?[them,us]:[us,them];
 const trace=tracePlayers(agents.map(a=>a.player));
 const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:record.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(r,trace.decisions);assert(evidence.valid&&r.seed===record.seed,JSON.stringify({seed:record.seed,change,evidence}));
 assert.deepEqual(r[other].brought,record.opp,'opponent preview changed');
 assert.deepEqual(r[side].brought,change?record.candidate.chosen:record.own);
 if(!change||record.candidate.chosen.join()===record.own.join())assert.equal(r.winner===side,record.win,'baseline result did not reproduce');
 const events=r.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 return {seed:record.seed,foe:record.foe,side,change,oldWin:record.win,newWin:r.winner===side,oldLead:record.oldLead,newLead:change?record.newLead:record.oldLead,oppLead:record.opposingLead,evidence,events};
}
// Explicit fixed control checks before candidate games. The archive already has all
// baseline outcomes; do not rerun hundreds of battles just to duplicate them.
const controlIDs=[16,17,20,21];
const controls=controlIDs.map(i=>replay(input.rows[i],false));
save('control-replays',controls);
print('CONTROL',{games:controls.length,exact:controls.length});
const rows=[];
// Identical ordered four implies the identical decision stream on the archived
// seed. Replay every changed ordered selection; the four native controls above
// verify reproduction. Reuse unchanged archived outcomes explicitly.
const replaySeeds=fullGate?records.filter(r=>r.candidate.chosen.join()!==r.own.join()).map(r=>r.seed):input.replaySeeds;
for(const seed of replaySeeds){
 const r=bySeed.get(seed);assert(r);
 const result=replay(r,true);rows.push(result);
 print('REPLAY',{seed,foe:r.foe,old:r.oldLead,new:r.newLead,oldWin:r.win,newWin:result.newWin});
}
const summary={...stats,scope:'archived loss-enriched diagnostic only; no independent result or certification',fieldDigest:WEEKEND_DIGEST,controlReplays:controls.length,baselineWins:rows.filter(r=>r.oldWin).length,candidateWins:rows.filter(r=>r.newWin).length,rescued:rows.filter(r=>!r.oldWin&&r.newWin).length,regressions:rows.filter(r=>r.oldWin&&!r.newWin).length,attempts:[...controls,...rows].reduce((s,r)=>s+r.evidence.attempts,0),liveAuthorization:false,promoted:false};
save('replays',rows);save('summary',summary);
print('FINISH',summary);

if(fullGate){
 const actual=new Map(rows.map(r=>[r.seed,r]));
 assert.equal(actual.size,replaySeeds.length);
 const all=records.map(r=>{
  const a=actual.get(r.seed);
  assert(!!a===(r.candidate.chosen.join()!==r.own.join()));
  return {seed:r.seed,foe:r.foe,event:foes.get(r.foe).event,oldWin:r.win,
   newWin:a?a.newWin:r.win,oldLead:r.oldLead,newLead:r.newLead,replayed:!!a};
 });
 const summarize=r=>({games:r.length,baselineWins:r.filter(x=>x.oldWin).length,candidateWins:r.filter(x=>x.newWin).length,
  rescued:r.filter(x=>!x.oldWin&&x.newWin).length,regressions:r.filter(x=>x.oldWin&&!x.newWin).length});
 const totals=summarize(all);
 assert.equal(totals.games,200);assert.equal(totals.baselineWins,132);
 const targeted=summarize(all.filter(r=>input.replaySeeds.includes(r.seed)));
 assert.deepEqual(targeted,{games:32,baselineWins:10,candidateWins:14,rescued:4,regressions:0},'previous diagnostic not reproduced');
 const events={};
 for(const event of new Set(all.map(r=>r.event)))events[event]=summarize(all.filter(r=>r.event===event));
 const maxDrop=Math.max(...Object.values(events).map(r=>(r.baselineWins-r.candidateWins)/r.games));
 // Precommitted launch gate, NOT a certification or policy promotion threshold.
 // Keep the current policy if aggregate regresses or an event drops >15 points.
 const gate={scope:'archived matched lead-only launch gate; no policy promotion',sourceRun:input.sourceRun,
  candidateHash:input.candidateHash,fieldDigest:WEEKEND_DIGEST,source:json(out+'source.json'),
  ...totals,replayed:rows.length,unchangedOrderedPreview:all.filter(r=>!r.replayed).length,controlReplays:controls.length,
  targeted,events,maxDrop,passed:totals.candidateWins>=totals.baselineWins&&maxDrop<=0.15,
  nativeAttempts:[...controls,...rows].reduce((s,r)=>s+r.evidence.attempts,0),liveAuthorization:false};
 save('launch-gate',gate);save('matched-outcomes',all);print('LAUNCH_GATE',gate);
}
