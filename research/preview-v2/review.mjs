import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as v1} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {analyzePreview as v2} from '../../champions-lab/src/engine/policy/preview-v2-candidate.ts';
import {HeuristicPlayer as CandidatePlayer} from '../../champions-lab/src/engine/policy/heuristic-v2-candidate.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {hash} from '../offline/core.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const out='reports/preview-v2/';
const save=(n,x)=>fs.writeFileSync(out+n+'.json',JSON.stringify(x)+'\n',{flag:'wx'});
const input=json('research/preview-v2/reference-memory.json'),source=json(out+'source.json');
const cert=json('reports/md/migration-certification.json');
assert(cert.passed&&cert.format===input.format);
assert.equal(input.sourceRun,52444059469);
assert.equal(input.sourceArtifactSha256,'ab3833a65c72d10d3740981b017523d1b893ab6708bd128ee3fcabf7f3969180');
assert.equal(input.policySha256,source.v1PreviewSha256);
assert.equal(input.fieldDigest,WEEKEND_DIGEST);
assert.equal(input.rows.length,200);assert.equal(input.rows.filter(r=>r.win).length,134);
assert.equal(new Set(input.rows.map(r=>seedFrom(r.seed).join())).size,200);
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
const other=s=>s==='p1'?'p2':'p1',pair=(team,inds)=>inds.slice(0,2).map(i=>team[i].species).sort().join('+');
const decode=s=>s.slice(5).split('').map(d=>Number(d)-1),encode=ids=>'team '+ids.map(i=>i+1).join('');
const analyze=(policy,row,own,opp,which)=>policy(dex,{side:which==='us'?row.side:other(row.side),myTeam:own,oppTeam:zeros(opp)},rng(hash32(row.seed+which))());
function verifyChoice(a,row){
 assert.equal(a.chosen.length,4);assert.equal(new Set(a.chosen).size,4);assert(a.chosen.every(i=>i>=0&&i<6));
 assert(a.chosenMega===null||a.chosen.includes(a.chosenMega));assert.equal(a.leadScores.length,6);
 assert(a.leadScores.every(s=>Number.isFinite(s.score)));assert(a.previewDiagnostics);
}
function margin(events,side){
 let turn=0,ko=[0,0];
 for(const l of events){
  const s=l.split('|');
  if(s[1]==='turn')turn=Number(s[2]);
  else if(s[1]==='faint'&&(turn===1||turn===2))for(let i=turn-1;i<2;i++)ko[i]+=s[2].startsWith(side)?-1:1;
 }
 return ko;
}
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
function replay(row,foe,choice,kind){
 // Fixed opponent: consume the ordinary preview RNG draw, then return exactly the archived v1 order.
 const us=makePlayer({type:'heuristic'},dex,hash32(row.seed+'us'));
 const them=makePlayer({type:'heuristic'},dex,hash32(row.seed+'them'));
 function override(agent,ordered){
  const original=agent.player.preview.bind(agent.player);
  agent.player.preview=info=>{assert.equal(decode(original(info)).length,4);return encode(ordered);};
 }
 override(them,row.opp);
 if(kind==='v2'){
  us.player=new CandidatePlayer(dex,{seed:hash32(row.seed+'us')});
  const original=us.player.preview.bind(us.player);
  us.player.preview=info=>{const s=original(info);assert.deepEqual(decode(s),choice.chosen,'candidate runtime preview mismatch');return s;};
 }else override(us,row.own);
 const flip=row.side==='p2',agents=flip?[them,us]:[us,them],trace=tracePlayers(agents.map(a=>a.player));
 const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:row.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(r,trace.decisions);assert(evidence.valid&&r.seed===row.seed,JSON.stringify({seed:row.seed,kind,evidence}));
 assert.deepEqual(r[other(row.side)].brought,row.opp);assert.deepEqual(r[row.side].brought,kind==='v2'?choice.chosen:row.own);
 const events=r.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 const win=r.winner===row.side,ko=margin(events,row.side);
 if(kind==='v1'){assert.equal(win,row.win);assert.deepEqual(ko,row.t1t2KoMargin);}
 return {seed:row.seed,foe:row.foe,side:row.side,kind,win,ko,evidence,events,actualMega:events.filter(x=>x.startsWith('|-mega|'+row.side)).map(x=>x.split('|').slice(2,4))};
}
const comparisons=[],results=[],controls=[];
const checks=new Set([0,8,20,22,42,48,136,199]);
for(const [i,row] of input.rows.entries()){
 const foe=foes.get(row.foe);assert(foe);
 const b=analyze(v1,row,team,foe.team,'us'),enemy=analyze(v1,row,foe.team,team,'them');
 assert.deepEqual(b.chosen,row.own);assert.deepEqual(enemy.chosen,row.opp);
 if(checks.has(i))controls.push(replay(row,foe,b,'v1'));
 const c=analyze(v2,row,team,foe.team,'us');verifyChoice(c,row);
 const result=replay(row,foe,c,'v2');results.push(result);
 const report={seed:row.seed,foe:row.foe,event:foe.event,side:row.side,oldWin:row.win,newWin:result.win,
  oldOwn:row.own,newOwn:c.chosen,opp:row.opp,oldLead:pair(team,row.own),newLead:pair(team,c.chosen),opposingLead:pair(foe.team,row.opp),oldMega:row.plannedMega,newMega:c.chosenMega,actualMega:result.actualMega,
  oldKo:row.t1t2KoMargin,newKo:result.ko,oldScores:row.leadScores,newScores:c.leadScores,reason:c.previewDiagnostics,evidence:result.evidence};
 comparisons.push(report);
 console.log('MATCH',JSON.stringify({i,seed:row.seed,foe:row.foe,old:report.oldLead,next:report.newLead,against:report.opposingLead,oldWin:row.win,newWin:result.win,oldKo:report.oldKo,newKo:report.newKo}));
 // Incremental receipt survives a failed gate or incomplete run; never rescore an incomplete dataset.
 fs.appendFileSync(out+'incremental.jsonl',JSON.stringify(report)+'\n');
}
save('controls',controls);save('replays',results);save('comparisons',comparisons);
const summarize=rs=>({games:rs.length,baselineWins:rs.filter(r=>r.oldWin).length,candidateWins:rs.filter(r=>r.newWin).length,rescued:rs.filter(r=>!r.oldWin&&r.newWin).length,regressed:rs.filter(r=>r.oldWin&&!r.newWin).length,
 baselineBehindT1:rs.filter(r=>r.oldKo[0]<0).length,candidateBehindT1:rs.filter(r=>r.newKo[0]<0).length,baselineBehindT2:rs.filter(r=>r.oldKo[1]<0).length,candidateBehindT2:rs.filter(r=>r.newKo[1]<0).length});
const totals=summarize(comparisons),events={};
for(const event of new Set(comparisons.map(r=>r.event)))events[event]=summarize(comparisons.filter(r=>r.event===event));
const maxDrop=Math.max(...Object.values(events).map(r=>(r.baselineWins-r.candidateWins)/r.games));
const gate={scope:'fixed v1 opponents, native replay; exposed diagnostic panel, not independent validation',source,sourceRun:input.sourceRun,candidateHash:input.candidateHash,fieldDigest:WEEKEND_DIGEST,
 ...totals,changedOrderedFour:comparisons.filter(r=>r.oldOwn.join()!==r.newOwn.join()).length,
 changedBringFour:comparisons.filter(r=>r.oldOwn.slice().sort().join()!==r.newOwn.slice().sort().join()).length,
 changedPlannedMega:comparisons.filter(r=>r.oldMega!==r.newMega).length,controlReplays:controls.length,events,maxDrop,
 passed:totals.games===200&&controls.length===8&&totals.candidateWins>=totals.baselineWins&&maxDrop<=.15,
 nativeAttempts:[...controls,...results].reduce((s,r)=>s+r.evidence.attempts,0),liveAuthorization:false,productionPolicyChanged:false};
save('gate',gate);
const compact={schema:'pokeprotocol.offline-preview-memory.v2',scope:'diagnostic only; never fit on this exposed panel and call the result independent',sourceRun:process.env.GITHUB_RUN_ID??null,referenceRun:input.sourceRun,format:input.format,fieldDigest:input.fieldDigest,teamHash:input.candidateHash,source,
 comparisons:comparisons.map(({reason,evidence,...row})=>({...row,reason:{sampled:reason.sampled,selected:reason.selected,selectedScore:reason.selectedScore,sampledScore:reason.sampledScore,opponentPairs:reason.opponentPairs},nativeEvidenceValid:evidence.valid})),gate};
save('memory',compact);
console.log('V2_GATE',JSON.stringify(gate));
