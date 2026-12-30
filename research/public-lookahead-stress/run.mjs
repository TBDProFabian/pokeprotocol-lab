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
import {stress} from './stress.mjs';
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

const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/public-lookahead-stress/';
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
function replay(r,foe,c){
 const us=makePlayer({type:'heuristic'},dex,hash32(r.seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(r.seed+'them'));
 function override(agent,ordered){const original=agent.player.preview.bind(agent.player);agent.player.preview=info=>{assert.match(original(info),/^team [1-6]{4}$/);return encode(ordered);};}
 override(us,c.own);override(them,c.enemy);
 const original=us.player.choose.bind(us.player);let report=null;
 us.player.choose=(v,ctx)=>{const baseline=original(v,ctx);if(!report&&v.turn===1&&v.request.active){assert.equal(baseline,r.decision.base.choice);report=stress(v,r.decision,dex);}return baseline;};
 const flip=r.side==='p2',agents=flip?[them,us]:[us,them],trace=tracePlayers(agents.map(a=>a.player));
 const result=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:r.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(result,trace.decisions);assert(evidence.valid);
 assert.equal(result.winner===r.side,r.battles.A.win);assert.deepEqual(result[r.side].brought,c.own);assert.deepEqual(result[other(r.side)].brought,c.enemy);
 assert.deepEqual(margin(result.log,r.side),r.battles.A.ko);
 assert(report);return {nativeToken:r.nativeToken,foe:r.foe,family:r.family,priorObservation:r.battles.B.win?'rescued':'regressed',originalMetrics:r.decision.alternative,report,evidence};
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

const dir='research/public-lookahead/receipts/52669689294/',receipt=json(dir+'receipt.json');
assert.equal(receipt.artifactSha256,'cae535c53100d8f3e355b3928ffe15bb66494b1bb5248b691ffa382acb7c2d9a');
const bytes=gunzipSync(Buffer.from(receipt.chunks['rows.json'].map(n=>{assert.equal(sha(dir+n),receipt.retainedMembers[n]);return read(dir+n).trim();}).join(''),'base64'));
assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.originalMembers['rows.json']);
const studies=JSON.parse(bytes).filter(r=>r.decision);
assert.equal(studies.length,7);
const results=[];
for(const r of studies){
 const f=foeMap.get(r.foe);assert(f&&f.family===r.family&&roster(f.team)===r.roster);
 const c=choices(r,f);assert.deepEqual(c.own,r.own);assert.deepEqual(c.enemy,r.opp);
 const result=replay(r,f,c);results.push(result);console.log('STRESS_CASE',JSON.stringify({foe:r.foe,priorObservation:result.priorObservation,stats:result.report.stats,robust:result.report.robust,skips:result.report.skips.length}));
}
const gate={sourceReceiptSha256:sha(dir+'receipt.json'),stressSourceSha256:sha('research/public-lookahead-stress/stress.mjs'),runnerSha256:sha('research/public-lookahead-stress/run.mjs'),cases:results.length,nativeBaselineReplays:results.length,nativeAttempts:results.reduce((n,x)=>n+x.evidence.attempts,0),pairedCells:results.reduce((n,x)=>n+x.report.traces.length,0),skips:results.reduce((n,x)=>n+x.report.skips.length,0),robust:results.filter(x=>x.report.robust).map(x=>({foe:x.foe,priorObservation:x.priorObservation})),scope:'exposed post-run sensitivity only, not performance validation; no new candidate battle or policy',productionPolicyChanged:false,liveAuthorization:false};
save('results',results);save('gate',gate);console.log('STRESS_GATE',JSON.stringify(gate));
