import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as v1} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {buildModel,dmg,effSpeed,movePriority,priorityBlocked,comboKO} from '../../champions-lab/src/engine/policy/model.ts';
import {gunzipSync} from 'node:zlib';
import {makeFacts,isolatedAlternatives} from './facts.mjs';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {hash} from '../offline/core.mjs';
import {FORMAT,profile} from '../strategic-memory/advisor.mjs';
import {eligible,publicState,actionSignature} from '../decision-memory/decision.mjs';
import {fit,recommend} from './learner.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/tactical-fact-memory/';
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
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],decisionSha256:sha('research/decision-memory/decision.mjs'),learnerSha256:sha('research/tactical-fact-memory/learner.mjs'),factSha256:sha('research/tactical-fact-memory/facts.mjs'),modelSourceSha256:sha('champions-lab/src/engine/policy/model.ts')};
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
function replay(row,foe,c,arm,expected=null,model=null){
 const us=makePlayer({type:'heuristic'},dex,hash32(row.seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(row.seed+'them'));
 function override(agent,ordered){
  const original=agent.player.preview.bind(agent.player);
  agent.player.preview=info=>{assert.match(original(info),/^team [1-6]{4}$/);return encode(ordered);};
 }
 override(us,c.own);override(them,c.enemy);
 const original=us.player.choose.bind(us.player);
 let decision=null,applied=false,recommendation=null;
 us.player.choose=(view,ctx)=>{
  const actual=original(view,ctx);
  if(decision||!eligible(view))return actual;
  const position=buildModel(view,dex);position.positionWeight=POSITION_WEIGHT;position.legacy=false;
  const ranked=us.player.rank(position,slotActions(view));
  const candidates=isolatedAlternatives(ranked,actual,encodeJoint);
  if(!candidates)return actual;
  const factory=makeFacts(view,dex,{buildModel,dmg,effSpeed,movePriority,priorityBlocked,comboKO});
  const alts=Object.fromEntries(Object.entries(candidates).map(([a,x])=>[a,{choice:encodeJoint(x.joint),signature:actionSignature(view,x.joint),eval:x.eval,facts:factory.joint(x.joint)}]));
  decision={turn:view.turn,index:trace.decisions.length,state:publicState(view),facts:factory.state,alternatives:alts};
  if(expected){assert.deepEqual(decision,expected.decision,'counterfactual decision did not reproduce');assert.deepEqual(trace.decisions,expected.trace.slice(0,decision.index),'native decision prefix differed');}
  const requested=arm==='M'?(recommendation=recommend(model,identity,decision)).arm:arm;
  const next=requested==='A'?actual:alts[requested].choice;
  applied=next!==actual;
  return next;
 };
 const flip=row.side==='p2',agents=flip?[them,us]:[us,them],trace=tracePlayers(agents.map(a=>a.player));
 const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:row.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(r,trace.decisions);assert(evidence.valid&&r.seed===row.seed,JSON.stringify({seed:row.seed,foe:row.foe,arm,evidence}));
 assert.deepEqual(r[other(row.side)].brought,c.enemy);assert.deepEqual(r[row.side].brought,c.own);
 if(expected){assert.deepEqual(decision,expected.decision);assert(applied,'duplicate or absent intervention should be reused');}
 const events=r.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 const win=r.winner===row.side,ko=margin(events,row.side);
 return {arm,win,ko,decision,applied,recommendation,evidence,events,trace:trace.decisions};
}
const compact=({events,trace,decision,...b})=>b;
const roster=t=>t.map(base).sort().join('|');
const priorDir='research/decision-memory/receipts/52598424520/',expDir='research/decision-memory-expansion/receipts/52604597497/';
const priorReceipt=json(priorDir+'receipt.json'),expReceipt=json(expDir+'receipt.json');
assert.equal(expReceipt.artifactSha256,'de917760dd0c87491414d75a4caf488a60bd7de504e3006f513dcb81c304aa24');
for(const [f,digest] of Object.entries(priorReceipt.retainedMembers))assert.equal(sha(priorDir+f),digest);
// Do not read prior held-out outcomes: only verify prior fit, panel and receipt members needed for provenance.
const unpack=n=>{const b=gunzipSync(Buffer.from(read(expDir+n+'.json.gz.b64').trim(),'base64'));assert.equal(createHash('sha256').update(b).digest('hex'),expReceipt.originalMembers[n+'.json']);return JSON.parse(b);};
const prevTraining=unpack('training'),expPanel=unpack('panel'),expModel=unpack('model');
assert.equal(prevTraining.length,680);assert.equal(expModel.trainingGames,880);
const older=Array.from({length:4},(_,i)=>json(priorDir+'training-0'+i+'.json')).flat();
assert.equal(older.length,200);assert.equal(older.filter(r=>r.battles.A.win).length,134);
const reference=[...older.map(r=>({...r,family:'source:'+r.foe})),...prevTraining];
const bySeed=new Map(reference.map(x=>[x.nativeToken,x]));assert.equal(bySeed.size,880);
identity.priorReceiptSha256=sha(expDir+'receipt.json');
identity.familyRule='same original source tournament roster and constructed siblings count as one family';
const previousPanel=json(priorDir+'panel.json'),beforePanel=json('research/strategic-memory/receipts/52596169717/panel.json');
const trainFoes=new Map(expPanel.training.map(f=>[f.id,f]));
function freezePanel(){
 const wanted=new Set([...field.train,...field.select,...field.test].map(f=>roster(f.team)));
 const known=rows=>{for(const f of rows){const raw=f.rows?.map(([species])=>({species}));if(raw?.length===6)wanted.add(roster(raw));}};
 for(const p of ['research/offline/sheets.json','research/offline/dec24.json','research/offline/dec24-final.json'])known(json(p));
 for(const e of json('research/dec17/field.json'))for(const t of [...e.teams.map(t=>t.map(row=>row[0])),...e.topHalf])if(t.length===6)wanted.add(roster(t.map(species=>({species}))));
 for(const f of [...previousPanel.panel,...beforePanel.panel,...expPanel.training,...expPanel.near,...expPanel.diffuse])wanted.add(roster(f.team));
 wanted.add(roster(team));
 const priorRosterCount=wanted.size,tokens=new Set([...reference.map(r=>r.nativeToken),...previousPanel.panel.flatMap(f=>f.seeds.map(s=>s.nativeToken)),...beforePanel.panel.flatMap(f=>f.seeds.map(s=>s.nativeToken)),...expPanel.near.flatMap(f=>f.seeds.map(s=>s.nativeToken)),...expPanel.diffuse.flatMap(f=>f.seeds.map(s=>s.nativeToken))]);
 const random=rng(hash32('fact-memory-native-validation-v1')),pick=xs=>xs[Math.floor(random()*xs.length)];
 const shuffle=xs=>{const c=xs.slice();for(let i=c.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[c[i],c[j]]=[c[j],c[i]];}return c;};
 const near=[],diffuse=[],seeds=id=>['p1','p2'].map(side=>{
  for(let i=0;i<100;i++){const seed='tactical-fact-memory-novel-v1|'+id+'|'+side+'|'+i,nativeToken=seedFrom(seed).join();if(!tokens.has(nativeToken)){tokens.add(nativeToken);return {seed,side,nativeToken};}}
  throw Error('seed space exhausted');
 });
 const donorSets=field.train.flatMap(f=>f.team.map((set,slot)=>({set,source:f.id,slot})));
 const valid=t=>new Set(t.map(base)).size===6&&t.some(s=>dict.items.find(i=>i.id===key(s.item))?.megaStone)&&validateTeam(t).ok;
 for(const f of field.test){
  const rr=older.filter(r=>r.foe===f.id);
  const slots=[0,1,2,3,4,5].sort((a,b)=>rr.filter(r=>r.opp.includes(a)).length-rr.filter(r=>r.opp.includes(b)).length||a-b);
  let done=false;
  for(const slot of slots){if(done)break;for(const donor of shuffle(donorSets)){
   if(f.team.some(s=>base(s)===base(donor.set)))continue;
   const t=f.team.map((s,i)=>structuredClone(i===slot?donor.set:s)),k=roster(t);if(wanted.has(k)||!valid(t))continue;
   wanted.add(k);const id=10000+f.id;
   near.push({id,kind:'near-validation',parent:f.id,family:'source:'+f.id,event:f.event,donor:[donor.source,donor.slot],replaced:slot,team:t,seeds:seeds(id)});done=true;break;
  }}
  assert(done,'no new legal sibling');
 }
 for(let i=0;diffuse.length<32&&i<30000;i++){
  const a=pick(field.train),b=pick(field.train);if(a.id===b.id)continue;
  const t=[...shuffle(a.team).slice(0,4),...shuffle(b.team).slice(0,2)].map(s=>structuredClone(s)),k=roster(t);if(wanted.has(k)||!valid(t))continue;
  wanted.add(k);const id=12000+diffuse.length;
  diffuse.push({id,kind:'diffuse-validation',parent:[a.id,b.id],family:'diffuse:'+a.id+':'+b.id,team:t,seeds:seeds(id)});
 }
 assert.deepEqual([near.length,diffuse.length],[68,32]);assert.equal(new Set([...near,...diffuse].map(f=>roster(f.team))).size,100);
 assert.equal(new Set([...near,...diffuse].flatMap(f=>f.seeds.map(s=>s.nativeToken))).size,200);
 return {schema:'pokeprotocol.tactical-fact-panel.v1',scope:'fresh roster-disjoint synthetic siblings and diffuse combinations; not independent tournament evidence',priorRosterCount,priorReceiptSha256:identity.priorReceiptSha256,teamHash,fieldDigest:WEEKEND_DIGEST,near,diffuse};
}
const phase=process.argv[2];
if(phase==='freeze'){const p=freezePanel();save('panel',p);console.log('PANEL',p.near.length,p.diffuse.length,sha(out+'panel.json'));process.exit(0);}
const panel=json(out+'panel.json'),panelDigest=sha(out+'panel.json');assert.deepEqual(panel,freezePanel());
function paired(row,foe,c,arms,model=null){
 const base=replay(row,foe,c,'A'),draw=[base],battles={A:{...compact(base),reusedFrom:null}},choiceMap=new Map();
 if(base.decision)choiceMap.set(base.decision.alternatives.base.choice,'A');
 const recommendation=model?recommend(model,identity,base.decision):null;
 for(const tag of arms){
  const arm=tag==='M'?recommendation.arm:tag;
  const choice=base.decision?.alternatives[arm==='A'?'base':arm]?.choice;
  const reuse=arm==='A'||!choice?'A':choiceMap.get(choice);
  if(reuse){battles[tag]={...battles[reuse],arm:tag,reusedFrom:reuse};continue;}
  const b=replay(row,foe,c,arm,base);draw.push(b);battles[tag]={...compact(b),arm:tag,reusedFrom:null};choiceMap.set(choice,tag);
 }
 return {decision:base.decision,battles,draw,recommendation};
}
const ARMS=['A','P','S'];
const summarize=(rows,arm)=>{
 const material=rows.filter(r=>r.battles.A.ko[1]>0),changed=rows.filter(r=>r.battles[arm].applied);
 return {games:rows.length,eligible:rows.filter(r=>r.decision).length,changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,
 baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles[arm].win).length,
 rescued:rows.filter(r=>!r.battles.A.win&&r.battles[arm].win).length,regressed:rows.filter(r=>r.battles.A.win&&!r.battles[arm].win).length,
 materialLeadT2:material.length,materialLeadT2BaselineWins:material.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:material.filter(r=>r.battles[arm].win).length};
};
const tally=(raw)=>({nativeGames:raw.length,nativeAttempts:raw.reduce((s,r)=>s+r.evidence.attempts,0)});
function compare(row,foe,kind,arms,model,rows,raw,oldRow=null){
 const c=choices(row,foe),r=paired(row,foe,c,arms,model);
 if(oldRow){
  assert.deepEqual(c.own,oldRow.own);assert.deepEqual(c.enemy,oldRow.opp);
  assert.equal(r.battles.A.win,oldRow.battles.A.win);assert.deepEqual(r.battles.A.ko,oldRow.battles.A.ko);
 }
 const rec={kind,fold:foe.kind,seed:row.seed,nativeToken:row.nativeToken,foe:foe.id,family:foe.family??('source:'+foe.id),event:foe.event,
  side:row.side,roster:roster(foe.team),own:c.own,opp:c.enemy,decision:r.decision,recommendation:r.recommendation,battles:r.battles};
 rows.push(rec);
 for(const b of r.draw)raw.push({seed:row.seed,foe:foe.id,side:row.side,...b});
 if(rows.length%20===0)console.log('FACT_PROGRESS',kind,rows.length,raw.length);
}
if(phase==='train'){
 const rows=[],raw=[];
 // Re-execute already exposed training seeds to recover facts that cannot be reconstructed from old HP buckets.
 for(const r of reference){const f=trainFoes.get(r.foe);assert(f&&r.family===f.family&&roster(f.team)===r.roster);compare(r,f,'exposed-training',['P','S'],null,rows,raw,r);}
 assert.equal(rows.length,880);
 const model=fit(rows,identity);
 const summary=Object.fromEntries(['P','S'].map(a=>[a,summarize(rows,a)]));
 save('training',rows);save('training-replays',raw);save('model',model);
 save('training-summary',{identity,panelDigest,trainingGames:rows.length,baselineReproduced:880,sourceFamilies:new Set(rows.map(r=>r.family)).size,comparisonEntries:model.samples.length,
  distinctPatterns:new Set(model.samples.map(s=>JSON.stringify(s.feature.key))).size,summary,...tally(raw),liveAuthorization:false,productionPolicyChanged:false});
 console.log('FACT_TRAIN',JSON.stringify({summary,samples:model.samples.length,...tally(raw)}));
}else if(phase==='validate'){
 const model=json(out+'model.json'),ts=json(out+'training-summary.json'),training=json(out+'training.json');
 assert.deepEqual(model,fit(training,identity));assert.deepEqual(ts.identity,identity);assert.equal(ts.panelDigest,panelDigest);
 const trainRosters=new Set(training.map(x=>x.roster)),trainTokens=new Set(training.map(x=>x.nativeToken));
 const rows=[],raw=[];
 for(const f of [...panel.near,...panel.diffuse]){
  assert(!trainRosters.has(roster(f.team)));assert(f.seeds.every(s=>!trainTokens.has(s.nativeToken)));
  for(const row of f.seeds)compare({...row,foe:f.id},f,'new-synthetic-validation',['M'],model,rows,raw);
 }
 assert.equal(rows.length,200);assert.equal(new Set(rows.map(r=>r.nativeToken)).size,200);
 const summaries=Object.fromEntries(['all','near-validation','diffuse-validation'].map(k=>[k,summarize(k==='all'?rows:rows.filter(r=>r.fold===k),'M')]));
 const m=summaries.all,recommendations=Object.fromEntries(ARMS.map(a=>[a,rows.filter(r=>r.recommendation.arm===a).length]));
 const diagnostic={exactActionMatches:rows.filter(r=>r.recommendation.ranked?.some(x=>x.exact>0)).length,compatibleStateMatches:rows.filter(r=>r.recommendation.ranked?.some(x=>x.compatible>0)).length,maxFamilySupport:Math.max(0,...rows.flatMap(r=>(r.recommendation.ranked??[]).map(x=>x.support)))};
 const passed=m.changed>=12&&m.changedFamilies>=3&&m.rescued>=3&&m.rescued>=2*m.regressed&&m.candidateWins>m.baselineWins&&m.materialLeadT2CandidateWins>=m.materialLeadT2BaselineWins&&['near-validation','diffuse-validation'].every(k=>summaries[k].candidateWins>=summaries[k].baselineWins);
 const gate={identity,panelDigest,modelSha256:sha(out+'model.json'),trainSummarySha256:sha(out+'training-summary.json'),summaries,recommendations,diagnostic,...tally(raw),passed,scope:'synthetic research validation only; no production policy promotion or live authorization',liveAuthorization:false,productionPolicyChanged:false};
 save('validation',rows);save('validation-replays',raw);save('gate',gate);console.log('FACT_GATE',JSON.stringify(gate));
}else throw Error('use freeze, train or validate');
