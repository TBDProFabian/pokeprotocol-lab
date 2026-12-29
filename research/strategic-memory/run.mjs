import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzePreview as v1} from '../../champions-lab/src/engine/policy/preview-audit-candidate.ts';
import {analyzePreview as v2} from '../../champions-lab/src/engine/policy/preview-v2-candidate.ts';
import {HeuristicPlayer as NewTurn} from '../../champions-lab/src/engine/policy/heuristic-v2-candidate.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {hash} from '../offline/core.mjs';
import {FORMAT,ARMS,profile,fit,recommend} from './advisor.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p)),out='reports/strategic-memory/';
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
const identity={format:FORMAT,teamHash,fieldDigest:WEEKEND_DIGEST,policies:[source.v1PreviewSha256,source.baselineTurnSha256,source.candidatePreviewSha256,source.candidateTurnSha256],advisorSha256:sha('research/strategic-memory/advisor.mjs')};
const zeros=t=>t.map(s=>({...s,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}}));
const other=s=>s==='p1'?'p2':'p1',encode=ids=>'team '+ids.map(i=>i+1).join('');
const sorted=x=>x.slice().sort((a,b)=>a-b).join(','),pair=(team,inds)=>inds.slice(0,2).map(i=>team[i].species).sort().join('+');
const analyze=(policy,row,own,opp,which)=>policy(dex,{side:which==='us'?row.side:other(row.side),myTeam:own,oppTeam:zeros(opp)},rng(hash32(row.seed+which))());
function choices(row,foe){
 const a=analyze(v1,row,team,foe.team,'us'),c=analyze(v2,row,team,foe.team,'us'),enemy=analyze(v1,row,foe.team,team,'them');
 const route=c.previewDiagnostics.routes[c.previewDiagnostics.sampled];
 assert.equal(sorted(route.bring),sorted(a.chosen));assert.equal(route.mega,a.chosenMega);
 const restricted=[...route.best.pair,...route.bring.filter(i=>!route.best.pair.includes(i))];
 assert.equal(new Set(restricted).size,4);assert.equal(sorted(restricted),sorted(a.chosen));
 return {A:a.chosen,B:restricted,C:a.chosen,D:restricted,E:c.chosen,enemy:enemy.chosen,mega:a.chosenMega,fullMega:c.chosenMega,reason:{jointScore:route.best.score,mean:route.best.mean,tail:route.best.tail,planned:route.best.planned}};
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
function replay(row,foe,c,arm){
 const us=makePlayer({type:'heuristic'},dex,hash32(row.seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(row.seed+'them'));
 if(arm==='C'||arm==='D')us.player=new NewTurn(dex,{seed:hash32(row.seed+'us')});
 function override(agent,ordered){
  const original=agent.player.preview.bind(agent.player);
  // Consume the ordinary policy RNG draw to preserve downstream RNG streams.
  agent.player.preview=info=>{assert.match(original(info),/^team [1-6]{4}$/);return encode(ordered);};
 }
 override(us,c[arm]);override(them,c.enemy);
 const flip=row.side==='p2',agents=flip?[them,us]:[us,them],trace=tracePlayers(agents.map(a=>a.player));
 const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed:row.seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(r,trace.decisions);assert(evidence.valid&&r.seed===row.seed,JSON.stringify({seed:row.seed,foe:row.foe,arm,evidence}));
 assert.deepEqual(r[other(row.side)].brought,c.enemy);assert.deepEqual(r[row.side].brought,c[arm]);
 const events=r.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 const win=r.winner===row.side,ko=margin(events,row.side);
 const actualMega=events.filter(x=>x.startsWith('|-mega|'+row.side)).map(x=>x.split('|').slice(2,4));
 // Preserve the first two turns and full outcome/evidence in permanent compact memory; full replay in artifact.
 const opening=events.slice(0,events.findIndex(x=>x==='|turn|3')<0?events.length:events.findIndex(x=>x==='|turn|3'));
 return {win,ko,own:c[arm],lead:pair(team,c[arm]),actualMega,evidence,opening,events};
}
function compact({events,...b}){return b}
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
 const prior=used.size,random=rng(hash32('strategic-memory-novel-rosters-v1')),pick=xs=>xs[Math.floor(random()*xs.length)];
 const panel=[],tokens=new Set(old.rows.map(r=>seedFrom(r.seed).join()));
 for(let attempt=0;panel.length<48&&attempt<30000;attempt++){
  const a=pick(field.train),b=pick(field.train);
  if(a.id===b.id)continue;
  const shuffled=xs=>{let c=xs.slice();for(let i=c.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[c[i],c[j]]=[c[j],c[i]];}return c;};
  const sets=[...shuffled(a.team).slice(0,4),...shuffled(b.team).slice(0,2)].map(x=>structuredClone(x));
  const k=roster(sets);
  if(used.has(k)||new Set(sets.map(base)).size!==6||!sets.some(s=>dict.items.find(i=>i.id===key(s.item))?.megaStone)||!validateTeam(sets).ok)continue;
  used.add(k);
  const id=2000+panel.length;
  const seeds=['p1','p2'].map(side=>{
   for(let i=0;i<100;i++){
    const seed='strategic-memory-novel-v1|'+id+'|'+side+'|'+i,token=seedFrom(seed).join();
    if(!tokens.has(token)){tokens.add(token);return {seed,side,nativeToken:token};}
   }
   throw Error('seed space exhausted');
  });
  panel.push({id,kind:'synthetic-new-roster',parent:[a.id,b.id],team:sets,publicProfile:profile(sets),seeds});
 }
 assert.equal(panel.length,48);
 assert.equal(new Set(panel.map(f=>roster(f.team))).size,48);
 assert.equal(new Set(panel.flatMap(f=>f.seeds.map(s=>s.nativeToken))).size,96);
 return {schema:'pokeprotocol.novel-roster-stress.v1',scope:'synthetic combinations from public training sets; not independent tournament evidence',priorRosterCount:prior,teamHash,fieldDigest:WEEKEND_DIGEST,panel};
}
const phase=process.argv[2];
if(phase==='freeze'){
 const panel=freezePanel();save('panel',panel);console.log('PANEL',panel.panel.length,'native seeds',panel.panel.flatMap(x=>x.seeds).length,'digest',sha(out+'panel.json'));process.exit(0);
}
const panel=json(out+'panel.json'),panelDigest=sha(out+'panel.json');
assert.equal(panel.fieldDigest,WEEKEND_DIGEST);assert.deepEqual(panel,freezePanel());
const summarize=(rows,arm)=>({games:rows.length,baselineWins:rows.filter(r=>r.battles.A.win).length,candidateWins:rows.filter(r=>r.battles[arm].win).length,
 rescued:rows.filter(r=>!r.battles.A.win&&r.battles[arm].win).length,regressed:rows.filter(r=>r.battles.A.win&&!r.battles[arm].win).length,
 baselineBehindT1:rows.filter(r=>r.battles.A.ko[0]<0).length,candidateBehindT1:rows.filter(r=>r.battles[arm].ko[0]<0).length,
 baselineBehindT2:rows.filter(r=>r.battles.A.ko[1]<0).length,candidateBehindT2:rows.filter(r=>r.battles[arm].ko[1]<0).length});
if(phase==='train'){
 const rows=[],raw=[];
 for(const [i,row] of old.rows.entries()){
  const prev=archive.rows[i],foe=foes.get(row.foe);assert(foe);assert.equal(prev.seed,row.seed);assert.equal(prev.oldWin,row.win);
  const c=choices(row,foe);
  assert.deepEqual(c.A,row.own);assert.deepEqual(c.enemy,row.opp);assert.deepEqual(c.E,prev.newOwn);assert.equal(c.fullMega,prev.newMega);
  const battles={};
  for(const a of ARMS){const b=replay(row,foe,c,a);raw.push({seed:row.seed,arm:a,...b});battles[a]=compact(b);}
  assert.equal(battles.A.win,row.win);assert.deepEqual(battles.A.ko,row.t1t2KoMargin);
  const rec={kind:'exposed-training',seed:row.seed,nativeToken:seedFrom(row.seed).join(),foe:row.foe,event:foe.event,side:row.side,publicProfile:profile(foe.team),opp:c.enemy,plannedMega:c.mega,reason:c.reason,battles};
  rows.push(rec);fs.appendFileSync(out+'training-incremental.jsonl',JSON.stringify(rec)+'\n');
  console.log('ABLATION',i,row.foe,JSON.stringify(Object.fromEntries(ARMS.map(a=>[a,battles[a].win]))));
 }
 assert.equal(rows.length,200);assert.equal(rows.filter(r=>r.battles.A.win).length,134);
 const summary=Object.fromEntries(ARMS.slice(1).map(a=>{
  const totals=summarize(rows,a),events=Object.fromEntries([...new Set(rows.map(r=>r.event))].map(e=>[e,summarize(rows.filter(r=>r.event===e),a)]));
  const maxDrop=Math.max(...Object.values(events).map(r=>(r.baselineWins-r.candidateWins)/r.games));
  return [a,{...totals,events,maxDrop,passed:totals.candidateWins>=134&&maxDrop<=.15}];
 }));
 // Candidate selection uses only exposed training evidence; freeze before viewing synthetic outcomes.
 const chosen=ARMS.slice(1).filter(a=>summary[a].passed).sort((a,b)=>summary[b].candidateWins-summary[a].candidateWins||ARMS.indexOf(a)-ARMS.indexOf(b))[0]??'A';
 const model=fit(rows,identity);
 save('training-replays',raw);save('training',rows);save('model',model);
 save('selection',{identity,panelDigest,sourceRun:old.sourceRun,v2Run:archive.run,summary,chosen,nativeGames:raw.length,nativeAttempts:raw.reduce((s,r)=>s+r.evidence.attempts,0),liveAuthorization:false,productionPolicyChanged:false});
 console.log('ABLATION_SUMMARY',JSON.stringify({summary,chosen}));
}else if(phase==='validate'){
 const selected=json(out+'selection.json'),model=json(out+'model.json');
 assert.deepEqual(selected.identity,identity);assert.deepEqual(model.identity,identity);assert.equal(selected.panelDigest,panelDigest);
 assert.equal(model.games,200);assert.equal(new Set(model.groups.map(g=>g.profile.fingerprint)).size,model.groups.length);
 const trained=new Set(model.groups.map(g=>g.profile.species.join('|')));
 const results=[],replays=[];
 for(const foe of panel.panel){
  assert(!trained.has(foe.publicProfile.species.join('|')),'roster leakage');
  // Recommendation fixed for roster before battle; no actual opponent selection or results passed to advisor.
  const recommendation=recommend(model,identity,foe.publicProfile);
  for(const row0 of foe.seeds){
   const row={...row0,foe:foe.id},c=choices(row,foe),arms=[...new Set(['A',selected.chosen,recommendation.arm])],battles={};
   for(const arm of arms){
    const b=replay(row,foe,c,arm);replays.push({seed:row.seed,arm,...b});battles[arm]=compact(b);
   }
   battles.fixed=battles[selected.chosen];battles.memory=battles[recommendation.arm];
   const rec={kind:'novel-synthetic-stress',seed:row.seed,nativeToken:row.nativeToken,foe:foe.id,side:row.side,publicProfile:foe.publicProfile,recommendation,selectedFixed:selected.chosen,opp:c.enemy,battles};
   results.push(rec);fs.appendFileSync(out+'validation-incremental.jsonl',JSON.stringify(rec)+'\n');
   console.log('NOVEL',row.seed,selected.chosen,recommendation.arm,battles.A.win,battles.fixed.win,battles.memory.win);
  }
 }
 assert.equal(results.length,96);assert.equal(new Set(results.map(r=>r.nativeToken)).size,96);
 const fixed=summarize(results,'fixed'),memory=summarize(results,'memory');
 const gate={scope:'exposed training plus new synthetic roster stress, not real-world independent certification',identity,panelDigest,selectionSha256:sha(out+'selection.json'),modelSha256:sha(out+'model.json'),chosen:selected.chosen,fixed,memory,
 recommendations:Object.fromEntries(ARMS.map(a=>[a,results.filter(r=>r.recommendation.arm===a).length])),
 nativeGames:replays.length,nativeAttempts:replays.reduce((s,r)=>s+r.evidence.attempts,0),
 passed:selected.chosen!=='A'&&selected.summary[selected.chosen]?.passed===true&&fixed.candidateWins>=fixed.baselineWins,
 memoryPassed:memory.candidateWins>=memory.baselineWins&&results.some(r=>r.recommendation.arm!=='A'),liveAuthorization:false,productionPolicyChanged:false};
 save('validation-replays',replays);save('validation',results);save('gate',gate);console.log('STRATEGIC_MEMORY_GATE',JSON.stringify(gate));
}else throw Error('use freeze, train, or validate');
