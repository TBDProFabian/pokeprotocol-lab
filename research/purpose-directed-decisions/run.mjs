import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as v1} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {buildModel,dmg,effSpeed,movePriority,priorityBlocked,comboKO} from '../../champions-lab/src/engine/policy/model.ts';
import {gunzipSync} from 'node:zlib';
import {makeFacts} from '../tactical-fact-memory/facts.mjs';
import {scope,propose} from './purpose.mjs';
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

const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/purpose-directed-decisions/';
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
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],decisionSha256:sha('research/decision-memory/decision.mjs'),purposeSha256:sha('research/purpose-directed-decisions/purpose.mjs'),runnerSha256:sha('research/purpose-directed-decisions/run.mjs'),factSha256:sha('research/tactical-fact-memory/facts.mjs'),modelSourceSha256:sha('champions-lab/src/engine/policy/model.ts')};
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
  if(!pos)return actual;
  const model=buildModel(view,dex);model.positionWeight=POSITION_WEIGHT;model.legacy=false;
  const ranked=us.player.rank(model,slotActions(view));
  let f=null;const factory=()=>f??=makeFacts(view,dex,{buildModel,dmg,effSpeed,movePriority,priorityBlocked,comboKO});
  const rec=propose(ranked,actual,encodeJoint,factory,()=>publicState(view),pos);
  scanned.push({turn:view.turn,position:pos.position,phase:pos.phase,reason:rec.reason,considered:rec.considered});
  if(!rec.proposal)return actual;
  decision={turn:view.turn,index:trace.decisions.length,...rec.proposal};assert.equal(decision.base.choice,actual);assert.notEqual(decision.alternative.choice,actual);
  if(expected){assert.deepEqual(decision,expected.decision,'purpose decision did not reproduce');assert.deepEqual(scanned,expected.scanned,'purpose scan differed');assert.deepEqual(trace.decisions,expected.trace.slice(0,decision.index),'native decision prefix differed');}
  applied=arm==='B';
  return applied?decision.alternative.choice:actual;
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
const priorDir='research/decision-memory/receipts/52598424520/',expDir='research/decision-memory-expansion/receipts/52604597497/',factDir='research/tactical-fact-memory/receipts/52612274993/';
const oldReceipt=json(priorDir+'receipt.json'),expReceipt=json(expDir+'receipt.json'),factReceipt=json(factDir+'receipt.json');
assert.equal(factReceipt.artifactSha256,'23d6234d6ccc0403af7d69dcca5592d0c1338472757ec81a08f47aacb09e5d74');
const oldPanels=(d,n)=>{const b=gunzipSync(Buffer.from(read(d+n+'.json.gz.b64').trim(),'base64'));assert.equal(createHash('sha256').update(b).digest('hex'),expReceipt.originalMembers[n+'.json']);return JSON.parse(b);};
const factUnpack=n=>{const b=gunzipSync(Buffer.from(factReceipt.chunks[n].map(p=>{assert.equal(sha(factDir+p),factReceipt.retainedMembers[p]);return read(factDir+p).trim();}).join(''),'base64'));assert.equal(createHash('sha256').update(b).digest('hex'),factReceipt.originalMembers[n+'.json']);return JSON.parse(b);};
const earlier=json(priorDir+'panel.json'),strategic=json('research/strategic-memory/receipts/52596169717/panel.json'),expPanel=oldPanels(expDir,'panel'),factPanel=factUnpack('panel'),exposed=factUnpack('training');
assert.equal(exposed.length,880);
identity.priorReceiptSha256=sha(factDir+'receipt.json');
identity.workflowReceiptSha256=sha('research/workflow-reflexion/receipt/receipt.json');
identity.familyRule='one near sibling per original tournament roster; diffuse donors disjoint from each other; synthetic only';
function freezePanel(){
 const wanted=new Set([...field.train,...field.select,...field.test].map(f=>roster(f.team)));
 const known=rows=>{for(const f of rows){const raw=f.rows?.map(([species])=>({species}));if(raw?.length===6)wanted.add(roster(raw));}};
 for(const p of ['research/offline/sheets.json','research/offline/dec24.json','research/offline/dec24-final.json'])known(json(p));
 for(const e of json('research/dec17/field.json'))for(const t of [...e.teams.map(t=>t.map(row=>row[0])),...e.topHalf])if(t.length===6)wanted.add(roster(t.map(species=>({species}))));
 const prior=[...earlier.panel,...strategic.panel,...expPanel.training,...expPanel.near,...expPanel.diffuse,...factPanel.near,...factPanel.diffuse];
 for(const f of prior)wanted.add(roster(f.team));wanted.add(roster(team));
 const tokens=new Set([...exposed.map(r=>r.nativeToken),...prior.flatMap(f=>f.seeds.map(s=>s.nativeToken))]),priorRosterCount=wanted.size,priorTokenCount=tokens.size;
 const random=rng(hash32('purpose-directed-native-panel-v1')),shuffle=xs=>{const c=xs.slice();for(let i=c.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[c[i],c[j]]=[c[j],c[i]];}return c;};
 const near=[],diffuse=[],makeSeeds=id=>['p1','p2'].map(side=>{
  for(let i=0;i<100;i++){const seed='purpose-directed-native-v1|'+id+'|'+side+'|'+i,nativeToken=seedFrom(seed).join();if(!tokens.has(nativeToken)){tokens.add(nativeToken);return {seed,side,nativeToken};}}
  throw Error('seed space exhausted');
 });
 const valid=t=>new Set(t.map(base)).size===6&&t.some(s=>dict.items.find(i=>i.id===key(s.item))?.megaStone)&&validateTeam(t).ok;
 const donors=field.train.flatMap(f=>f.team.map((set,slot)=>({set,source:f.id,slot})));
 // Round robin source events to diversify near sibling families independently of results.
 const events=new Map();for(const f of shuffle(field.test)){const a=events.get(f.event)??[];a.push(f);events.set(f.event,a);}
 const queues=shuffle([...events.values()]),parents=[];
 while(parents.length<24){for(const q of queues){if(q.length&&parents.length<24)parents.push(q.shift());}}
 for(const f of parents){
  let done=false;
  for(const slot of shuffle([0,1,2,3,4,5])){if(done)break;for(const donor of shuffle(donors)){
   if(f.team.some(s=>base(s)===base(donor.set)))continue;
   const t=f.team.map((s,i)=>structuredClone(i===slot?donor.set:s)),k=roster(t);
   if(wanted.has(k)||!valid(t))continue;
   wanted.add(k);const id=20000+f.id;
   near.push({id,kind:'near',parent:f.id,family:'source:'+f.id,event:f.event,donor:[donor.source,donor.slot],replaced:slot,team:t,seeds:makeSeeds(id)});done=true;break;
  }}assert(done,'no new legal sibling');
 }
 // 16 diffuse pairs with distinct training donor rosters across the diffuse panel.
 const pool=shuffle(field.train),used=new Set();
 while(diffuse.length<16){
  let done=false;
  for(const a of pool){if(done||used.has(a.id))continue;for(const b of pool){if(done||a.id===b.id||used.has(b.id))continue;for(let i=0;i<20;i++){
   const t=[...shuffle(a.team).slice(0,4),...shuffle(b.team).slice(0,2)].map(s=>structuredClone(s)),k=roster(t);
   if(wanted.has(k)||!valid(t))continue;
   wanted.add(k);used.add(a.id);used.add(b.id);const id=23000+diffuse.length;
   diffuse.push({id,kind:'diffuse',parent:[a.id,b.id],family:'diffuse:'+a.id+':'+b.id,event:[a.event,b.event],team:t,seeds:makeSeeds(id)});done=true;break;
  }}}
  assert(done,'no new diffuse pair');
 }
 assert.deepEqual([near.length,diffuse.length],[24,16]);assert.equal(used.size,32);
 assert.equal(new Set([...near,...diffuse].map(f=>roster(f.team))).size,40);assert.equal(new Set([...near,...diffuse].flatMap(f=>f.seeds.map(s=>s.nativeToken))).size,80);
 return {schema:'pokeprotocol.purpose-directed-panel.v1',scope:'novel synthetic rosters, not independent real tournament evidence',priorRosterCount,priorTokenCount,identity,near,diffuse};
}
const phase=process.argv[2];
if(phase==='freeze'){const p=freezePanel();save('panel',p);console.log('PANEL',p.near.length,p.diffuse.length,sha(out+'panel.json'));process.exit(0);}
assert.equal(phase,'evaluate');
const panel=json(out+'panel.json');assert.deepEqual(panel,freezePanel());
const rows=[],raw=[];
for(const f of [...panel.near,...panel.diffuse])for(const row of f.seeds){
 const rr={...row,foe:f.id},c=choices(rr,f),a=replay(rr,f,c,'A');
 const b=a.decision?replay(rr,f,c,'B',a):null;
 if(b)assert.equal(a.netBeforeDecision,b.netBeforeDecision);
 const battles={A:{...compact(a),reusedFrom:null},B:b?{...compact(b),reusedFrom:null}:{...compact(a),arm:'B',reusedFrom:'A'}};
 const record={seed:row.seed,nativeToken:row.nativeToken,side:row.side,foe:f.id,roster:roster(f.team),family:f.family,event:f.event,fold:f.kind,own:c.own,opp:c.enemy,decision:a.decision,battles};
 rows.push(record);for(const r of [a,b].filter(Boolean))raw.push({seed:row.seed,foe:f.id,side:row.side,...r});
 if(rows.length%10===0)console.log('PURPOSE_PROGRESS',rows.length,raw.length);
}
assert.equal(rows.length,80);assert.equal(new Set(rows.map(r=>r.nativeToken)).size,80);
function summarize(rows){
 const changed=rows.filter(r=>r.decision),rescued=changed.filter(r=>!r.battles.A.win&&r.battles.B.win),regressed=changed.filter(r=>r.battles.A.win&&!r.battles.B.win),early=rows.filter(r=>r.battles.A.ko[1]>0);
 return {games:rows.length,baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles.B.win).length,
  changed:changed.length,changedFamilies:new Set(changed.map(r=>r.family)).size,rescued:rescued.length,rescuedFamilies:new Set(rescued.map(r=>r.family)).size,regressed:regressed.length,
  baselinePositiveT2:early.length,candidatePositiveT2:rows.filter(r=>r.battles.B.ko[1]>0).length,
  materialLeadT2BaselineWins:early.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:early.filter(r=>r.battles.B.win).length,
  immediateNetKOChange:changed.reduce((n,r)=>n+r.battles.B.netAtDecision-r.battles.A.netAtDecision,0)};
}
const all=summarize(rows),near=summarize(rows.filter(r=>r.fold==='near')),diffuse=summarize(rows.filter(r=>r.fold==='diffuse'));
const changed=rows.filter(r=>r.decision);
const byPurpose=Object.fromEntries([...new Set(changed.map(r=>r.decision.judgment.purpose))].sort().map(k=>[k,summarize(changed.filter(r=>r.decision.judgment.purpose===k))]));
const byPosition=Object.fromEntries(['behind','ahead','even-or-uncertain'].map(k=>[k,summarize(changed.filter(r=>r.decision.position.position===k))]));
const byPhase=Object.fromEntries(['opening','midgame'].map(k=>[k,summarize(changed.filter(r=>r.decision.position.phase===k))]));
const scans={};for(const r of rows)for(const s of r.battles.A.scanned)scans[s.reason]=(scans[s.reason]??0)+1;
const byScannedPosition={};for(const r of rows)for(const s of r.battles.A.scanned)byScannedPosition[s.position]=(byScannedPosition[s.position]??0)+1;
const passed=all.changed>=12&&all.changedFamilies>=3&&all.rescued>=3&&all.rescuedFamilies>=3&&all.rescued>=2*all.regressed&&all.candidateWins>all.baselineWins&&
 all.candidatePositiveT2>=all.baselinePositiveT2&&all.materialLeadT2CandidateWins>=all.materialLeadT2BaselineWins&&[near,diffuse].every(x=>x.candidateWins>=x.baselineWins);
const reflections=changed.map(r=>{
 const a=r.battles.A,b=r.battles.B,outcome=a.win===b.win?a.win?'both-win':'both-lose':b.win?'rescued':'regressed';
 return {nativeToken:r.nativeToken,family:r.family,event:r.event,fold:r.fold,turn:r.decision.turn,position:r.decision.position,purpose:r.decision.judgment.purpose,actor:r.decision.judgment.actor,
  transition:[r.decision.judgment.from,r.decision.judgment.to],partner:r.decision.judgment.partner,justification:r.decision.judgment.description,predecisionEvidence:r.decision.judgment.features,
  observed:{baselineWin:a.win,alternativeWin:b.win,outcome,netKOAtDecision:[a.netAtDecision,b.netAtDecision]},status:'research episode; no causal mechanism established, no automatic policy learning'};
});
const gate={identity,panelSha256:sha(out+'panel.json'),summaries:{all,near,diffuse},byPurpose,byPosition,byPhase,scans,byScannedPosition,nativeGames:raw.length,nativeAttempts:raw.reduce((s,r)=>s+r.evidence.attempts,0),passed,
 threshold:'12 changes, >=3 families, >=3 rescued across >=3 families, >=2:1 rescues/regressions, overall lift, no early-lead conversion or subgroup regression',
 scope:'fresh synthetic evaluation only; no real tournament certification or promotion',productionPolicyChanged:false,liveAuthorization:false};
save('rows',rows);save('native-replays',raw);save('reflections',reflections);save('gate',gate);console.log('PURPOSE_GATE',JSON.stringify(gate));
