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
import {eligible,publicState,alternatives} from './decision.mjs';
import {stateDigest,fit,recommend} from './learner.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/decision-memory/';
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
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],decisionSha256:sha('research/decision-memory/decision.mjs'),learnerSha256:sha('research/decision-memory/learner.mjs')};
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
function freezePanel(){
 // Novel synthetic combinations only, using legal sets from the frozen *training* fold.
 // No benchmark outcomes inform the construction. Exclude all known roster archives.
 const used=new Set([...field.train,...field.select,...field.test].map(f=>roster(f.team)));
 const known=(rows)=>{for(const f of rows){const raw=f.rows?.map(([species])=>({species}));if(raw?.length===6)used.add(roster(raw));}};
 for(const path of ['research/offline/sheets.json','research/offline/dec24.json','research/offline/dec24-final.json'])known(json(path));
 for(const e of json('research/dec17/field.json')){
  for(const t of [...e.teams.map(t=>t.map(row=>row[0])),...e.topHalf])if(t.length===6)used.add(roster(t.map(species=>({species}))));
 }
 used.add(roster(team));
 const earlier=json('research/strategic-memory/receipts/52596169717/panel.json');
 for(const f of earlier.panel)used.add(roster(f.team));
 const prior=used.size,random=rng(hash32('decision-memory-novel-rosters-v1')),pick=xs=>xs[Math.floor(random()*xs.length)];
 const panel=[],tokens=new Set([...old.rows.map(r=>seedFrom(r.seed).join()),...earlier.panel.flatMap(f=>f.seeds.map(s=>s.nativeToken))]);
 for(let attempt=0;panel.length<48&&attempt<30000;attempt++){
  const a=pick(field.train),b=pick(field.train);
  if(a.id===b.id)continue;
  const shuffled=xs=>{let c=xs.slice();for(let i=c.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[c[i],c[j]]=[c[j],c[i]];}return c;};
  const sets=[...shuffled(a.team).slice(0,4),...shuffled(b.team).slice(0,2)].map(x=>structuredClone(x));
  const k=roster(sets);
  if(used.has(k)||new Set(sets.map(base)).size!==6||!sets.some(s=>dict.items.find(i=>i.id===key(s.item))?.megaStone)||!validateTeam(sets).ok)continue;
  used.add(k);
  const id=3000+panel.length;
  const seeds=['p1','p2'].map(side=>{
   for(let i=0;i<100;i++){
    const seed='decision-memory-novel-v1|'+id+'|'+side+'|'+i,token=seedFrom(seed).join();
    if(!tokens.has(token)){tokens.add(token);return {seed,side,nativeToken:token};}
   }
   throw Error('seed space exhausted');
  });
  panel.push({id,kind:'synthetic-new-roster',parent:[a.id,b.id],team:sets,publicProfile:profile(sets),seeds});
 }
 assert.equal(panel.length,48);
 assert.equal(new Set(panel.map(f=>roster(f.team))).size,48);
 assert.equal(new Set(panel.flatMap(f=>f.seeds.map(s=>s.nativeToken))).size,96);
 return {schema:'pokeprotocol.decision-novel-roster.v1',scope:'synthetic combinations from public training sets; not independent tournament evidence',priorRosterCount:prior,teamHash,fieldDigest:WEEKEND_DIGEST,panel};
}
const phase=process.argv[2];
if(phase==='freeze'){
 const panel=freezePanel();save('panel',panel);console.log('PANEL',panel.panel.length,'digest',sha(out+'panel.json'));process.exit(0);
}
const panel=json(out+'panel.json'),panelDigest=sha(out+'panel.json');assert.deepEqual(panel,freezePanel());
const ARMS=['A','P','S'];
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
const summarize=(rows,arm)=>{
 const eligible=rows.filter(r=>r.decision);
 const material=rows.filter(r=>r.battles.A.ko[1]>0);
 return {games:rows.length,eligible:eligible.length,changed:rows.filter(r=>r.battles[arm].applied).length,
 baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles[arm].win).length,
 rescued:rows.filter(r=>!r.battles.A.win&&r.battles[arm].win).length,regressed:rows.filter(r=>r.battles.A.win&&!r.battles[arm].win).length,
 materialLeadT2:material.length,materialLeadT2BaselineWins:material.filter(r=>r.battles.A.win).length,materialLeadT2CandidateWins:material.filter(r=>r.battles[arm].win).length};
};
if(phase==='train'){
 const rows=[],raw=[];
 for(const [i,row] of old.rows.entries()){
  const foe=foes.get(row.foe);assert(foe);const c=choices(row,foe);
  assert.deepEqual(c.own,row.own);assert.deepEqual(c.enemy,row.opp);
  const r=paired(row,foe,c,['P','S']);
  assert.equal(r.battles.A.win,row.win);assert.deepEqual(r.battles.A.ko,row.t1t2KoMargin);
  for(const b of r.draw)raw.push({seed:row.seed,foe:row.foe,side:row.side,...b});
  const rec={kind:'exposed-training',seed:row.seed,nativeToken:seedFrom(row.seed).join(),foe:row.foe,event:foe.event,side:row.side,roster:roster(foe.team),own:c.own,opp:c.enemy,decision:r.decision,battles:r.battles};
  rows.push(rec);fs.appendFileSync(out+'training-incremental.jsonl',JSON.stringify(rec)+'\n');
  console.log('DECISION',i,rec.foe,r.decision?.turn??0,JSON.stringify(Object.fromEntries(ARMS.map(a=>[a,r.battles[a].win]))));
 }
 assert.equal(rows.length,200);assert.equal(rows.filter(r=>r.battles.A.win).length,134);
 const summary=Object.fromEntries(['P','S'].map(a=>{
  const totals=summarize(rows,a),events=Object.fromEntries([...new Set(rows.map(r=>r.event))].map(e=>[e,summarize(rows.filter(r=>r.event===e),a)]));
  const maxDrop=Math.max(...Object.values(events).map(r=>(r.baselineWins-r.candidateWins)/r.games));
  return [a,{...totals,maxDrop,events,passed:totals.changed>0&&totals.candidateWins>=134&&totals.materialLeadT2CandidateWins>totals.materialLeadT2BaselineWins&&maxDrop<=.15}];
 }));
 const chosen=['P','S'].filter(a=>summary[a].passed).sort((a,b)=>summary[b].candidateWins-summary[a].candidateWins||a.localeCompare(b))[0]??'A';
 const model=fit(rows,identity);
 save('training',rows);save('training-replays',raw);save('model',model);
 save('selection',{identity,panelDigest,sourceRun:old.sourceRun,previousMemoryRun:52596169717,summary,chosen,nativeGames:raw.length,nativeAttempts:raw.reduce((s,r)=>s+r.evidence.attempts,0),liveAuthorization:false,productionPolicyChanged:false});
 console.log('DECISION_SUMMARY',JSON.stringify({chosen,summary,learnedComparisons:model.samples.length}));
}else if(phase==='validate'){
 const sel=json(out+'selection.json'),model=json(out+'model.json');
 assert.deepEqual(sel.identity,identity);assert.deepEqual(model.identity,identity);assert.equal(sel.panelDigest,panelDigest);
 const trained=new Set(model.samples.map(s=>s.roster)),results=[],raw=[];
 for(const foe of panel.panel){
  assert(!trained.has(roster(foe.team)),'roster leakage');
  for(const row0 of foe.seeds){
   const row={...row0,foe:foe.id},c=choices(row,foe),r=paired(row,foe,c,[...new Set([sel.chosen,'M'])].filter(a=>a!=='A'),model);
   const battles={...r.battles,fixed:r.battles[sel.chosen],memory:r.battles.M};
   for(const b of r.draw)raw.push({seed:row.seed,foe:row.foe,side:row.side,...b});
   const rec={kind:'novel-synthetic-stress',seed:row.seed,nativeToken:row.nativeToken,foe:foe.id,side:row.side,roster:roster(foe.team),own:c.own,opp:c.enemy,
      decision:r.decision,recommendation:r.recommendation,selectedFixed:sel.chosen,battles};
   results.push(rec);fs.appendFileSync(out+'validation-incremental.jsonl',JSON.stringify(rec)+'\n');
   console.log('NOVEL',row.seed,r.decision?.turn??0,sel.chosen,r.recommendation.arm,battles.A.win,battles.fixed.win,battles.memory.win);
  }
 }
 assert.equal(results.length,96);assert.equal(new Set(results.map(r=>r.nativeToken)).size,96);
 const fixed=summarize(results,'fixed'),memory=summarize(results,'memory');
 const gate={scope:'exposed diagnostics and newly generated synthetic rosters; not real tournament certification',identity,panelDigest,selectionSha256:sha(out+'selection.json'),modelSha256:sha(out+'model.json'),chosen:sel.chosen,fixed,memory,
  recommendations:Object.fromEntries(ARMS.map(a=>[a,results.filter(r=>r.recommendation.arm===a).length])),nativeGames:raw.length,nativeAttempts:raw.reduce((s,r)=>s+r.evidence.attempts,0),
  passed:sel.chosen!=='A'&&sel.summary[sel.chosen]?.passed===true&&fixed.changed>0&&fixed.candidateWins>=fixed.baselineWins,
  memoryPassed:memory.changed>0&&memory.candidateWins>=memory.baselineWins,liveAuthorization:false,productionPolicyChanged:false};
 save('validation',results);save('validation-replays',raw);save('gate',gate);console.log('DECISION_GATE',JSON.stringify(gate));
}else throw Error('use freeze, train, or validate');
