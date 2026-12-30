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

const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/actor-dependency/';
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
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],decisionSha256:sha('research/decision-memory/decision.mjs'),searchSha256:sha('research/actor-dependency/search.mjs'),valueSha256:sha('research/actor-dependency/value.mjs'),coverageSha256:sha('research/matchup-role-value/coverage.mjs'),fixtureSha256:sha(out+'fixture.json'),availabilitySha256:sha('research/actor-dependency/availability.mjs'),runnerSha256:sha('research/actor-dependency/run.mjs'),scopeSha256:sha('research/purpose-directed-decisions/purpose.mjs'),factSha256:sha('research/tactical-fact-memory/facts.mjs'),modelSourceSha256:sha('champions-lab/src/engine/policy/model.ts')};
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

const dir='research/matchup-role-value/receipts/52730166917/',receipt=json(dir+'receipt.json');
assert.equal(receipt.artifactSha256,'429c93872417071bdbeb6db5130a25941e528a50cf27a64357c8af9340ee82a6');
function unpack(name){
 const bytes=gunzipSync(Buffer.from(receipt.chunks[name].map(n=>{assert.equal(sha(dir+n),receipt.retainedMembers[n]);return read(dir+n).trim();}).join(''),'base64'));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.originalMembers[name]);return JSON.parse(bytes);
}
const candidates=unpack('rows.json').filter(r=>r.battles.A.scanned.some(s=>s.details.reason==='sandbox-rejected'&&s.details.error==='Error: unsupported role state'));
assert.equal(candidates.length,1);
const row=candidates[0],prior=unpack('native-replays.json').find(r=>r.seed===row.seed&&r.foe===row.foe&&r.arm==='A');
assert(prior&&prior.evidence.valid);
const priorRejection=prior.scanned.find(x=>x.details.reason==='sandbox-rejected').details;
const expDir='research/decision-memory-expansion/receipts/52604597497/',expReceipt=json(expDir+'receipt.json');
const expBytes=gunzipSync(Buffer.from(read(expDir+'panel.json.gz.b64').trim(),'base64'));
assert.equal(createHash('sha256').update(expBytes).digest('hex'),expReceipt.originalMembers['panel.json']);
const foe=JSON.parse(expBytes).training.find(x=>x.id===row.foe);assert(foe&&foe.family===row.family);
const c=choices(row,foe);assert.deepEqual(c.own,row.own);assert.deepEqual(c.enemy,row.opp);
const us=makePlayer({type:'heuristic'},dex,hash32(row.seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(row.seed+'them'));
function override(agent,ordered){const original=agent.player.preview.bind(agent.player);agent.player.preview=info=>{assert.match(original(info),/^team [1-6]{4}$/);return encode(ordered);};}
override(us,c.own);override(them,c.enemy);
const original=us.player.choose.bind(us.player);let recommendation=null;
us.player.choose=(view,ctx)=>{
 const action=original(view,ctx);
 if(view.turn===1&&view.request?.active&&!recommendation){
  recommendation=propose(view,action,dex);assert.equal(recommendation.root,priorRejection.root);
 }
 return action;
};
const flip=row.side==='p2',agents=flip?[them,us]:[us,them],trace=tracePlayers(agents.map(a=>a.player));
const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:row.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
const evidence=audit(r,trace.decisions);assert(evidence.valid);assert.equal(r.winner===row.side,prior.win);assert.deepEqual(r[row.side].brought,c.own);assert.deepEqual(r[other(row.side)].brought,c.enemy);
assert.deepEqual(trace.decisions,prior.trace,'native decisions changed in baseline replay');assert.deepEqual(margin(r.log,row.side),prior.ko);
assert(recommendation);const complete=!!recommendation.traces?.length;let coupled=0;
if(complete){
 assert.equal(recommendation.traces.length%48,0);assert(recommendation.traces.length>=96);
 coupled=recommendation.traces.filter(x=>x.availability?.own.latent.length||x.availability?.opponent.latent.length).length;
 assert(coupled>0,'recovered root had no coupled-state branches');
}
const signal={sourceRun:52730166917,foe:row.foe,sourceRoot:priorRejection.root,previous:priorRejection.reason,previousError:priorRejection.error,status:recommendation.reason,error:recommendation.error??null,
 baselineIdentical:true,baselineWin:prior.win,nativeGames:1,nativeAttempts:evidence.attempts,completedBranches:recommendation.traces?.length??0,coupledBranches:coupled,
 roleRecommendation:recommendation.alternative??null,materialRecommendation:recommendation.materialAlternative??null,passed:complete,productionPolicyChanged:false,liveAuthorization:false};
save('recovered-root',{identity,source:row.nativeToken,previous:priorRejection,recommendation,evidence,trace:trace.decisions,events:r.log});
save('gate',signal);console.log('ACTOR_GATE',JSON.stringify(signal));
