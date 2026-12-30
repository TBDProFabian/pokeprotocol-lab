import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as v1} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {POSITION_WEIGHT,opponentPlan,evaluate,planSlot} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {buildModel,dmg,effSpeed,movePriority,priorityBlocked,comboKO} from '../../champions-lab/src/engine/policy/model.ts';
import {gunzipSync} from 'node:zlib';
import {makeFacts} from '../tactical-fact-memory/facts.mjs';
import {scope} from '../purpose-directed-decisions/purpose.mjs';
import {propose} from './search.mjs';
import {slotActions,encodeJoint,jointActions} from '../../champions-lab/src/engine/policy/actions.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {hash} from '../offline/core.mjs';
import {FORMAT,profile} from '../strategic-memory/advisor.mjs';
import {eligible,publicState,actionSignature} from '../decision-memory/decision.mjs';

const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/support-potential/';
fs.mkdirSync(out,{recursive:true});
const save=(n,x)=>fs.writeFileSync(out+n+'.json',JSON.stringify(x)+'\n',{flag:'wx'});
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const old=json('research/preview-v2/reference-memory.json'),archive=json('research/strategic-memory/v2-archive.json'),source=json('reports/preview-v2/source.json');
assert.equal(archive.run,52571816530);
assert.equal(archive.artifactSha256,'f1f4852aa5268f488cb958b92a7b2e03afd5208498927a7ad4575b12b9999705');
assert.deepEqual(archive.gate.source,source);assert.equal(archive.gate.passed,false);
assert.equal(old.sourceRun,52444059469);
assert.equal(old.fieldDigest,WEEKEND_DIGEST);
assert.equal(archive.rows.length,200);assert.equal(old.rows.length,200);
assert.equal(json('reports/md/migration-certification.json').passed,true);
const dex=loadDex(),dict=json('data/md/dex.json'),ix=new Map(dict.species.map(s=>[s.id,s]));
const base=s=>{
 let k=key(s.species);
 for(const [prefix,suffix] of [['alolan','alola'],['hisuian','hisui'],['galarian','galar'],['paldean','paldea']]){
  if(k.startsWith(prefix)&&ix.has(k.slice(prefix.length)+suffix)){k=k.slice(prefix.length)+suffix;break;}
 }
 assert(ix.has(k),'unrecognized species '+s.species);
 return ix.get(k).baseSpecies;
};
const field=weekendField(validateTeam,base),foes=new Map(field.test.map(x=>[x.id,x]));
const team=importTeam(read('research/offline/weekend-seed.txt')),teamHash=hash(exportTeam(team));
assert.equal(teamHash,old.candidateHash);assert(validateTeam(team).ok);
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],decisionSha256:sha('research/decision-memory/decision.mjs'),searchSha256:sha('research/support-potential/search.mjs'),valueSha256:sha('research/support-potential/value.mjs'),optionSha256:sha('research/support-potential/option.mjs'),coverageSha256:sha('research/matchup-role-value/coverage.mjs'),auditSha256:sha(out+'audit.json'),runnerSha256:sha('research/support-potential/run.mjs'),scopeSha256:sha('research/purpose-directed-decisions/purpose.mjs'),factSha256:sha('research/tactical-fact-memory/facts.mjs'),modelSourceSha256:sha('champions-lab/src/engine/policy/model.ts')};
const zeros=t=>t.map(s=>({...s,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}}));
const other=s=>s==='p1'?'p2':'p1',encode=ids=>'team '+ids.map(i=>i+1).join('');
const sorted=x=>x.slice().sort((a,b)=>a-b).join(','),pair=(team,inds)=>inds.slice(0,2).map(i=>team[i].species).sort().join('+');
const analyze=(policy,row,own,opp,which)=>policy(dex,{side:which==='us'?row.side:other(row.side),myTeam:own,oppTeam:zeros(opp)},rng(hash32(row.seed+which))());
function choices(row,foe){
 const a=analyze(v1,row,team,foe.team,'us'),enemy=analyze(v1,row,foe.team,team,'them');
 return {own:a.chosen,enemy:enemy.chosen};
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
function replay(row,foe,c,arm,expected=null){
 const us=makePlayer({type:'heuristic'},dex,hash32(row.seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(row.seed+'them'));
 function override(agent,ordered){
  const original=agent.player.preview.bind(agent.player);
  agent.player.preview=info=>{assert.match(original(info),/^team [1-6]{4}$/);return encode(ordered);};
 }
 override(us,c.own);override(them,c.enemy);
 const original=us.player.choose.bind(us.player);
 let decision=null,applied=false;const scanned=[];
 us.player.choose=(view,ctx)=>{
  const actual=original(view,ctx);
  if(decision)return actual;
  const pos=scope(view);
  if(view.turn!==1||!pos||!view.request?.active)return actual;
  const rec=propose(view,actual,dex);
  scanned.push({turn:view.turn,position:pos.position,phase:pos.phase,reason:rec.reason,details:rec});
  if(!rec.alternative&&!rec.controlAlternative)return actual;
  decision={turn:view.turn,index:trace.decisions.length,position:pos,publicState:publicState(view),...rec};assert.equal(decision.base.choice,actual);assert(!rec.alternative||rec.alternative.choice!==actual);assert(!rec.controlAlternative||rec.controlAlternative.choice!==actual);
  if(expected){assert.deepEqual(decision,expected.decision,'role decision did not reproduce');assert.deepEqual(scanned,expected.scanned,'role scan differed');assert.deepEqual(trace.decisions,expected.trace.slice(0,decision.index),'native decision prefix differed');}
  const selected=arm==='B'?rec.controlAlternative:arm==='C'?rec.alternative:null;
  applied=!!selected;
  return selected?.choice??actual;
 };
 const flip=row.side==='p2',agents=flip?[them,us]:[us,them],trace=tracePlayers(agents.map(a=>a.player));
 const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:row.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(r,trace.decisions);assert(evidence.valid&&r.seed===row.seed,JSON.stringify({seed:row.seed,foe:row.foe,arm,evidence}));
 assert.deepEqual(r[other(row.side)].brought,c.enemy);assert.deepEqual(r[row.side].brought,c.own);
 if(expected){assert.deepEqual(decision,expected.decision);assert(applied);}
 const events=r.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 let current=0,netAtDecision=0,netBeforeDecision=0;
 for(const l of events){const x=l.split('|');if(x[1]==='turn')current=Number(x[2]);else if(x[1]==='faint'&&decision){const delta=x[2].startsWith(row.side)?-1:1;if(current<decision.turn)netBeforeDecision+=delta;if(current===decision.turn)netAtDecision+=delta;}}
 const win=r.winner===row.side,ko=margin(events,row.side);
 return {arm,win,ko,decision,applied,evidence,scanned,netBeforeDecision,netAtDecision,events,trace:trace.decisions};
}
const compact=({events,trace,decision,...b})=>b;
const roster=t=>t.map(base).sort().join('|');
const expDir='research/decision-memory-expansion/receipts/52604597497/',factDir='research/tactical-fact-memory/receipts/52612274993/';
const expReceipt=json(expDir+'receipt.json'),factReceipt=json(factDir+'receipt.json');
assert.equal(factReceipt.artifactSha256,'23d6234d6ccc0403af7d69dcca5592d0c1338472757ec81a08f47aacb09e5d74');
const expBytes=gunzipSync(Buffer.from(read(expDir+'panel.json.gz.b64').trim(),'base64'));
assert.equal(createHash('sha256').update(expBytes).digest('hex'),expReceipt.originalMembers['panel.json']);
const expPanel=JSON.parse(expBytes),foeMap=new Map(expPanel.training.map(f=>[f.id,f]));
const factBytes=gunzipSync(Buffer.from(factReceipt.chunks.training.map(p=>{assert.equal(sha(factDir+p),factReceipt.retainedMembers[p]);return read(factDir+p).trim();}).join(''),'base64'));
assert.equal(createHash('sha256').update(factBytes).digest('hex'),factReceipt.originalMembers['training.json']);
const exposed=JSON.parse(factBytes);assert.equal(exposed.length,880);
identity.factReceiptSha256=sha(factDir+'receipt.json');
identity.priorPurposeReceiptSha256=sha('research/purpose-directed-decisions/receipts/52656637655/receipt.json');
identity.workflowReceiptSha256=sha('research/workflow-reflexion/receipt/receipt.json');

const sourceDirectories=['research/public-lookahead/receipts/52669689294/','research/recovery-consensus/receipts/52657482168/','research/matchup-role-value/receipts/52730166917/'];
const previousFamilies=new Set(),previousTokens=new Set();
for(const dir of sourceDirectories){
 const receipt=json(dir+'receipt.json');
 const bytes=gunzipSync(Buffer.from(receipt.chunks['panel.json'].map(n=>{assert.equal(sha(dir+n),receipt.retainedMembers[n]);return read(dir+n).trim();}).join(''),'base64'));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.originalMembers['panel.json']);
 for(const r of JSON.parse(bytes).selected){previousTokens.add(r.nativeToken);if(dir.includes('matchup-role-value'))previousFamilies.add(r.family);}
}
identity.previousPanelReceiptSha256=sourceDirectories.map(dir=>sha(dir+'receipt.json'));
function freezePanel(){
 const random=rng(hash32('support-potential-exposed-v1'));
 const shuffle=xs=>{const c=xs.slice();for(let i=c.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[c[i],c[j]]=[c[j],c[i]];}return c;};
 const used=new Set(previousFamilies),selected=[];
 // Outcome-stratified and explicitly exposed diagnostic, NOT independent
 // validation. Never read any prior held-out outcomes for choosing cases.
 for(const win of [false,true]){
  for(const r of shuffle(exposed.filter(r=>r.battles.A.win===win))){
   if(used.has(r.family)||previousTokens.has(r.nativeToken)||!r.own.some(i=>team[i].moves.some(m=>['tailwind','auroraveil'].includes(m.toLowerCase().replace(/[^a-z]/g,'')))))continue;const f=foeMap.get(r.foe);assert(f&&f.family===r.family&&roster(f.team)===r.roster);
   used.add(r.family);selected.push({seed:r.seed,nativeToken:r.nativeToken,side:r.side,foe:r.foe,family:r.family,event:r.event,roster:r.roster,priorBaselineWin:win,priorBaselineKO:r.battles.A.ko,own:r.own,opp:r.opp});
   if(selected.filter(x=>x.priorBaselineWin===win).length===6)break;
  }
 }
 assert.equal(selected.length,12);assert.equal(new Set(selected.map(x=>x.family)).size,12);
 return {schema:'pokeprotocol.support-potential-exposed-panel.v1',identity,scope:'outcome-balanced exposed training diagnostic, not representative win rate or independent validation',selected};
}
assert.equal(json(out+'audit.json').passed,true);
const phase=process.argv[2];
if(phase==='freeze'){const p=freezePanel();save('panel',p);console.log('SUPPORT_PANEL',p.selected.length,sha(out+'panel.json'));process.exit(0);}
assert.equal(phase,'evaluate');
const panel=json(out+'panel.json');assert.deepEqual(panel,freezePanel());
const rows=[],raw=[];
for(const r of panel.selected){
 const f=foeMap.get(r.foe);assert(f&&f.family===r.family&&roster(f.team)===r.roster);
 const c=choices(r,f);assert.deepEqual(c.own,r.own);assert.deepEqual(c.enemy,r.opp);
 const a=replay(r,f,c,'A');assert.equal(a.win,r.priorBaselineWin);assert.deepEqual(a.ko,r.priorBaselineKO);
 const b=a.decision?.controlAlternative?replay(r,f,c,'B',a):null;
 const shared=!!(b&&a.decision?.alternative?.choice===a.decision.controlAlternative.choice);
 const d=a.decision?.alternative&&!shared?replay(r,f,c,'C',a):null;
 const battles={A:{...compact(a),reusedFrom:null},B:b?{...compact(b),reusedFrom:null}:{...compact(a),arm:'B',reusedFrom:'A'},
 C:d?{...compact(d),reusedFrom:null}:shared?{...compact(b),arm:'C',reusedFrom:'B'}:{...compact(a),arm:'C',reusedFrom:'A'}};
 for(const x of [b,d].filter(Boolean))assert.equal(a.netBeforeDecision,x.netBeforeDecision);
 rows.push({...r,decision:a.decision,battles});for(const x of [a,b,d].filter(Boolean))raw.push({seed:r.seed,foe:r.foe,side:r.side,...x});
 console.log('SUPPORT_PROGRESS',rows.length,raw.length);
}
function summarize(rows,arm){
 const changed=rows.filter(r=>r.battles[arm].applied),rescued=changed.filter(r=>!r.battles.A.win&&r.battles[arm].win),regressed=changed.filter(r=>r.battles.A.win&&!r.battles[arm].win),early=rows.filter(r=>r.battles.A.ko[1]>0);
 return {games:rows.length,baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles[arm].win).length,changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,
  rescued:rescued.length,rescuedFamilies:new Set(rescued.map(r=>r.family)).size,regressed:regressed.length,baselinePositiveT2:early.length,candidatePositiveT2:rows.filter(r=>r.battles[arm].ko[1]>0).length,
  materialLeadT2BaselineWins:early.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:early.filter(r=>r.battles[arm].win).length};
}
const summary=arm=>({all:summarize(rows,arm),losses:summarize(rows.filter(r=>!r.priorBaselineWin),arm),wins:summarize(rows.filter(r=>r.priorBaselineWin),arm)});
const B=summary('B'),C=summary('C'),all=C.all;
const scans={};for(const r of rows)for(const s of r.battles.A.scanned)scans[s.reason]=(scans[s.reason]??0)+1;
const valid=rows.flatMap(r=>r.battles.A.scanned).filter(x=>x.details.traces?.length),comparison={
 successfulRoots:valid.length,branches:valid.reduce((n,s)=>n+s.details.traces.length,0),supportOptionBranches:valid.reduce((n,s)=>n+s.details.traces.filter(t=>t.supportOptions?.own.options.length||t.supportOptions?.opponent.options.length).length,0),positiveSupportBranches:valid.reduce((n,s)=>n+s.details.traces.filter(t=>t.supportOptions?.own.value>0||t.supportOptions?.opponent.value>0).length,0),
 ungatedRankDisagreements:valid.filter(s=>s.details.control[0]?.choice!==s.details.support[0]?.choice).length,
 gatedDisagreements:valid.filter(s=>(s.details.controlAlternative?.choice??null)!==(s.details.alternative?.choice??null)).length,
 supportOnly:valid.filter(s=>s.details.alternative&&!s.details.controlAlternative).length,controlOnly:valid.filter(s=>!s.details.alternative&&s.details.controlAlternative).length,
 bothDifferent:valid.filter(s=>s.details.alternative&&s.details.controlAlternative&&s.details.alternative.choice!==s.details.controlAlternative.choice).length,
 shared:valid.filter(s=>s.details.alternative&&s.details.alternative.choice===s.details.controlAlternative?.choice).length};
const passed=all.changed>=3&&all.changedFamilies>=3&&all.rescued>=2&&all.rescuedFamilies>=2&&all.rescued>=2*all.regressed&&all.candidateWins>all.baselineWins&&all.candidateWins>B.all.candidateWins&&all.candidatePositiveT2>=all.baselinePositiveT2&&all.materialLeadT2CandidateWins>=all.materialLeadT2BaselineWins;
const reflections=rows.filter(r=>r.decision).map(r=>({nativeToken:r.nativeToken,foe:r.foe,family:r.family,decision:r.decision,observed:{A:r.battles.A.win,B:r.battles.B.win,C:r.battles.C.win,ko:[r.battles.A.ko,r.battles.B.ko,r.battles.C.ko]},status:'exposed research only; not validated policy'}));
const gate={identity,panelSha256:sha(out+'panel.json'),summaries:{B,C},comparison,scans,nativeGames:raw.length,nativeAttempts:raw.reduce((n,r)=>n+r.evidence.attempts,0),passed,
 scope:'Outcome-balanced exposed 12-family support diagnostic; previous role families and all prior diagnostic tokens excluded. Both arms use dependency-aware role valuation; passing permits independent validation only.',productionPolicyChanged:false,liveAuthorization:false};
save('rows',rows);save('native-replays',raw);save('reflections',reflections);save('gate',gate);console.log('SUPPORT_GATE',JSON.stringify(gate));
