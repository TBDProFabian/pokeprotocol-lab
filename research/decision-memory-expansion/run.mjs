import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as v1} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {POSITION_WEIGHT} from '../../champions-lab/src/engine/policy/heuristic.ts';
import {buildModel} from '../../champions-lab/src/engine/policy/model.ts';
import {slotActions,encodeJoint} from '../../champions-lab/src/engine/policy/actions.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {hash} from '../offline/core.mjs';
import {FORMAT,profile} from '../strategic-memory/advisor.mjs';
import {eligible,publicState,alternatives} from '../decision-memory/decision.mjs';
import {stateDigest,fit,recommend} from './learner.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/decision-memory-expansion/';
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
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],decisionSha256:sha('research/decision-memory/decision.mjs'),learnerSha256:sha('research/decision-memory-expansion/learner.mjs')};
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
  const alts=alternatives(view,ranked,actual,encodeJoint);
  if(!alts)return actual;
  decision={turn:view.turn,index:trace.decisions.length,state:publicState(view),alternatives:alts};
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
const priorDir='research/decision-memory/receipts/52598424520/';
const priorReceipt=json(priorDir+'receipt.json');
assert.equal(priorReceipt.artifactSha256,'65621ebb5e5a31dcc580e830c9a62b1cc5112c652401838d63222da74520242f');
for(const [f,digest] of Object.entries(priorReceipt.retainedMembers))assert.equal(sha(priorDir+f),digest);
const older=Array.from({length:4},(_,i)=>json(priorDir+'training-0'+i+'.json')).flat().map(({proofs,...x})=>({...x,family:'source:'+x.foe}));
assert.equal(older.length,200);assert.equal(new Set(older.map(x=>x.foe)).size,68);
assert.equal(older.filter(x=>x.battles.A.win).length,134);
const oldModel=json(priorDir+'model.json');
assert.deepEqual({...identity,learnerSha256:oldModel.identity.learnerSha256},oldModel.identity);
identity.priorReceiptSha256=sha(priorDir+'receipt.json');
identity.familyRule='source tournament roster plus all generated one-slot siblings; synthetic events never invented';
const previousPanel=json(priorDir+'panel.json');
const beforePanel=json('research/strategic-memory/receipts/52596169717/panel.json');
function freezePanel(){
 const wanted=new Set([...field.train,...field.select,...field.test].map(f=>roster(f.team)));
 const known=rows=>{for(const f of rows){const raw=f.rows?.map(([species])=>({species}));if(raw?.length===6)wanted.add(roster(raw));}};
 for(const p of ['research/offline/sheets.json','research/offline/dec24.json','research/offline/dec24-final.json'])known(json(p));
 for(const e of json('research/dec17/field.json'))for(const t of [...e.teams.map(t=>t.map(row=>row[0])),...e.topHalf])if(t.length===6)wanted.add(roster(t.map(species=>({species}))));
 for(const f of [...previousPanel.panel,...beforePanel.panel])wanted.add(roster(f.team));
 wanted.add(roster(team));
 const priorRosterCount=wanted.size,tokens=new Set([...older.map(r=>r.nativeToken),...previousPanel.panel.flatMap(f=>f.seeds.map(s=>s.nativeToken)),...beforePanel.panel.flatMap(f=>f.seeds.map(s=>s.nativeToken))]);
 const random=rng(hash32('family-memory-expansion-v1')),pick=xs=>xs[Math.floor(random()*xs.length)];
 const shuffle=xs=>{const c=xs.slice();for(let i=c.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[c[i],c[j]]=[c[j],c[i]];}return c;};
 const training=[],near=[],diffuse=[];
 const seeds=(id,num)=>{
  const result=[];
  for(let idx=0;idx<num;idx++){
   const side=idx%2?'p2':'p1';
   for(let i=0;i<100;i++){
    const seed='decision-family-expansion-v1|'+id+'|'+idx+'|'+i,nativeToken=seedFrom(seed).join();
    if(!tokens.has(nativeToken)){tokens.add(nativeToken);result.push({seed,side,nativeToken});break;}
   }
  }
  assert.equal(result.length,num);return result;
 };
 const sets=field.train.flatMap(f=>f.team.map((set,slot)=>({set,source:f.id,slot})));
 const valid=t=>new Set(t.map(base)).size===6&&t.some(s=>dict.items.find(i=>i.id===key(s.item))?.megaStone)&&validateTeam(t).ok;
 const neighbors=(f,id,fold)=>{
  const rr=older.filter(r=>r.foe===f.id);
  // Prefer a bench slot less often selected in the exposed matches; ties by slot.
  const slots=[0,1,2,3,4,5].sort((a,b)=>rr.filter(r=>r.opp.includes(a)).length-rr.filter(r=>r.opp.includes(b)).length||a-b);
  for(const slot of slots)for(const donor of shuffle(sets)){
   if(f.team.some(s=>base(s)===base(donor.set)))continue;
   const variant=f.team.map((s,i)=>structuredClone(i===slot?donor.set:s));
   const k=roster(variant);if(wanted.has(k)||!valid(variant))continue;
   wanted.add(k);
   return {id,kind:fold,parent:f.id,family:'source:'+f.id,event:f.event,donor:[donor.source,donor.slot],replaced:slot,team:variant,seeds:seeds(id,4)};
  }
  throw Error('no legal novel sibling for '+f.id);
 };
 for(const f of field.test){
  assert(older.some(r=>r.foe===f.id));
  training.push({id:f.id,kind:'known-roster-new-seeds',parent:f.id,family:'source:'+f.id,event:f.event,team:f.team,seeds:seeds(f.id,6)});
  training.push(neighbors(f,4000+f.id,'training-sibling'));
  near.push(neighbors(f,6000+f.id,'near-validation'));
 }
 for(let i=0;diffuse.length<48&&i<30000;i++){
  const a=pick(field.train),b=pick(field.train);if(a.id===b.id)continue;
  const t=[...shuffle(a.team).slice(0,4),...shuffle(b.team).slice(0,2)].map(s=>structuredClone(s));
  const k=roster(t);if(wanted.has(k)||!valid(t))continue;
  wanted.add(k);const id=8000+diffuse.length;
  diffuse.push({id,kind:'diffuse-validation',parent:[a.id,b.id],family:'diffuse:'+a.id+':'+b.id,team:t,seeds:seeds(id,2)});
 }
 assert.deepEqual([training.length,near.length,diffuse.length],[136,68,48]);
 const panels=[...training,...near,...diffuse];
 assert.equal(new Set(panels.map(f=>roster(f.team))).size,panels.length);
 const sizes=[training,near,diffuse].map(xs=>xs.flatMap(x=>x.seeds).length);
 assert.deepEqual(sizes,[680,272,96]);
 assert.equal(new Set(panels.flatMap(x=>x.seeds.map(y=>y.nativeToken))).size,1048);
 return {schema:'pokeprotocol.decision-memory-family-panel.v1',scope:'training: exposed historical sheets and legal one-slot siblings; validation: separate synthetic rosters, near-parent and diffuse; no independent real tournament claim',teamHash,fieldDigest:WEEKEND_DIGEST,priorRosterCount,priorReceiptSha256:identity.priorReceiptSha256,training,near,diffuse};
}
const phase=process.argv[2];
if(phase==='freeze'){const p=freezePanel();save('panel',p);console.log('PANEL',p.training.length,p.near.length,p.diffuse.length,sha(out+'panel.json'));process.exit(0);}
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
function comparisons(f,kind,arm,model,rows,raw){
 for(const row0 of f.seeds){
  const row={...row0,foe:f.id},c=choices(row,f),r=paired(row,f,c,arm,model);
  const rec={kind,fold:f.kind,seed:row.seed,nativeToken:row.nativeToken,foe:f.id,family:f.family,event:f.event,side:row.side,roster:roster(f.team),own:c.own,opp:c.enemy,decision:r.decision,recommendation:r.recommendation,battles:r.battles};
  rows.push(rec);
  for(const b of r.draw)raw.push({seed:row.seed,foe:f.id,side:row.side,...b});
  fs.appendFileSync(out+(model?'validation':'training')+'-incremental.jsonl',JSON.stringify(rec)+'\n');
 }
 console.log('FAMILY',f.kind,f.id,rows.length,raw.length);
}
if(phase==='train'){
 const rows=[],raw=[];
 for(const f of panel.training)comparisons(f,'exposed-training',['P','S'],null,rows,raw);
 assert.equal(rows.length,680);
 const all=[...older,...rows];
 const model=fit(all,identity);
 const summary=Object.fromEntries(['P','S'].map(a=>[a,summarize(rows,a)]));
 save('training',rows);save('training-replays',raw);save('model',model);
 save('training-summary',{identity,panelDigest,oldGames:older.length,newGames:rows.length,combinedGames:all.length,sourceFamilies:new Set(all.map(r=>r.family)).size,
  comparisonEntries:model.samples.length,distinctComparisons:new Set(model.samples.map(s=>s.token+JSON.stringify(s.alternative))).size,summary,...tally(raw),liveAuthorization:false,productionPolicyChanged:false});
 console.log('TRAIN',JSON.stringify({summary,comparisons:model.samples.length,...tally(raw)}));
}else if(phase==='validate'){
 const model=json(out+'model.json'),ts=json(out+'training-summary.json'),training=json(out+'training.json');
 assert.deepEqual(model,fit([...older,...training],identity));assert.deepEqual(ts.identity,identity);assert.equal(ts.panelDigest,panelDigest);
 const trainRosters=new Set([...older,...training].map(x=>x.roster)),trainTokens=new Set([...older,...training].map(x=>x.nativeToken));
 const rows=[],raw=[];
 for(const f of [...panel.near,...panel.diffuse]){
  assert(!trainRosters.has(roster(f.team)));assert(f.seeds.every(s=>!trainTokens.has(s.nativeToken)));
  comparisons(f,'new-synthetic-validation',['M'],model,rows,raw);
 }
 assert.equal(rows.length,368);assert.equal(new Set(rows.map(r=>r.nativeToken)).size,368);
 const summaries=Object.fromEntries(['all','near-validation','diffuse-validation'].map(k=>[k,summarize(k==='all'?rows:rows.filter(r=>r.fold===k),'M')]));
 const m=summaries.all;
 const recommendations=Object.fromEntries(ARMS.map(a=>[a,rows.filter(r=>r.recommendation.arm===a).length]));
 const diagnostic={exactActionMatches:rows.filter(r=>r.recommendation.ranked?.some(x=>x.exact>0)).length,
 compatibleStateMatches:rows.filter(r=>r.recommendation.ranked?.some(x=>x.compatible>0)).length,
 maxFamilySupport:Math.max(0,...rows.flatMap(r=>(r.recommendation.ranked??[]).map(x=>x.support)))};
 // Fixed precommitted research gate, not full protocol certification. No fitting or adjustment after this panel.
 const passed=m.changed>=12&&m.changedFamilies>=3&&m.rescued>=3&&m.rescued>=2*m.regressed&&m.candidateWins>m.baselineWins&&m.materialLeadT2CandidateWins>=m.materialLeadT2BaselineWins
  &&['near-validation','diffuse-validation'].every(k=>summaries[k].candidateWins>=summaries[k].baselineWins);
 const gate={identity,panelDigest,modelSha256:sha(out+'model.json'),trainSummarySha256:sha(out+'training-summary.json'),summaries,recommendations,diagnostic,...tally(raw),passed,
  scope:'synthetic validation only; even passing does not authorize live, production policy or certify a fresh team',liveAuthorization:false,productionPolicyChanged:false};
 save('validation',rows);save('validation-replays',raw);save('gate',gate);console.log('FAMILY_GATE',JSON.stringify(gate));
}else throw Error('use freeze, train or validate');
