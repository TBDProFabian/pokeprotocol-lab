import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildId,classifyTrack,compositionId,digest,executableId,FORMAT,openJournal,researchSpread,splitTournamentRows}
  from '../research/md/persistent-evolution/core.mjs';
import {advanceCampaign} from '../research/md/persistent-evolution/campaign.mjs';
import {mdEvent,topHalf,collectTournaments,completionEvidence,observedProvenance,publicSpeciesName,LIMITLESS} from '../research/md/persistent-evolution/tournament-source.mjs';
import {assessSet} from '../research/shared/discovery_usage_gate.ts';

const baseSpecies=set=>set.species.split('-')[0];
const set=(species,ability='ordinary')=>({species,ability,item:'',nature:'Serious',moves:['Trick','Protect','Surf','Tackle']});
const make=(...ids)=>ids.map(id=>set(id));
const deps={
  validate:sets=>({ok:sets.length===6&&new Set(sets.map(baseSpecies)).size===6,problems:['species clause']}),
  baseSpecies,
  classifyUsage:({species})=>({status:species==='Rare'?'low':species==='Unknown'?'unmeasured':'active'}),
  evaluatorId:'fixture evaluator',
  evaluate:async (_,__,seed,side)=>({seed,side,invalid_actions:0,terminal:true,outcome:'tie',latency_ms:0}),
};
const team=make('One','Two','Three','Four','Five','Six');
const pair=[set('Dondozo'),set('Tatsugiri-Droopy','Commander'),...team.slice(2)];
function temp(context) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'md-campaign-'));
  context.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('official legality, usage admission and directed tracks are distinct',()=>{
  const eligibility=(track,roster)=>classifyTrack(track,roster,deps);
  assert(eligibility('directed-commander',pair).eligible);
  assert(!eligibility('directed-alternative',pair).eligible);
  const alternative=[pair[0],set('Tatsugiri-Curly','Storm Drain'),...pair.slice(2)];
  assert(!eligibility('directed-commander',alternative).eligible);
  assert(eligibility('directed-alternative',alternative).eligible);
  assert(!eligibility('directed-alternative',team).eligible);
  for (const species of ['Rare','Unknown']) {
    const variant=[set(species),...team.slice(1)];
    assert(!eligibility('discovery-competitive',variant).eligible);
    assert(eligibility('discovery-exploration',variant).eligible);
  }
  const choiceTrick={...team[0],item:'Choice Scarf',moves:['Trick','Surf','Ice Beam','Hydro Pump']};
  const measured={species:{one:'active'},sets:{one:{
    nature:{serious:'active'},ability:{ordinary:'active'},move:{trick:'active',surf:'active',icebeam:'active',hydropump:'active'},
  }}};
  const moveFor=name=>({name,category:name==='Trick'?'Status':'Special'});
  assert.equal(assessSet(choiceTrick,measured,moveFor).status,'active');
  assert(eligibility('discovery-competitive',[choiceTrick,...team.slice(1)]).eligible);
});

test('execution, unordered builds and species compositions have separate identities',()=>{
  const reversed=[...pair].reverse();
  assert.notEqual(executableId(pair),executableId(reversed));
  assert.equal(buildId(pair),buildId(reversed));
  assert.equal(compositionId(pair,baseSpecies),compositionId([pair[0],set('Tatsugiri-Curly'),...pair.slice(2)],baseSpecies));
});

test('top half uses every eligible placing, including beyond 16, without crossing regulation',()=>{
  const event={id:'public-event',name:'Champions Regulation M-D',date:'2026-12-04',players:35,finished:true};
  assert(mdEvent(event,'2026-12-05'));
  assert(!mdEvent({...event,name:'Champions Regulation M-C'},'2026-12-05'));
  assert(!mdEvent({...event,name:'2027 Las Vegas Regional Championship',format:FORMAT},'2026-12-07'));
  assert(!mdEvent({...event,date:'2026-12-02T01:59:59Z'},'2026-12-05'));
  assert(!mdEvent({...event,finished:false},'2026-12-05'));
  const standings=Array.from({length:35},(_,i)=>({placing:i+1}));
  assert.equal(completionEvidence({...event,finished:undefined},standings),'full published standings');
  assert.equal(completionEvidence({...event,finished:undefined},standings.slice(0,18)),null);
  assert.deepEqual(topHalf(event,Array.from({length:35},(_,i)=>({placing:i+1}))).map(x=>x.placing),
    Array.from({length:18},(_,i)=>i+1));
});

test('collection checks every qualifying event and refuses partial upstream failures',async ()=>{
  const events=['a','b'].map(id=>({id,format:FORMAT,date:'2026-12-04',players:40}));
  const touched=[];
  const fetchRows=async url=>{
    if (url.includes('?')) return events;
    touched.push(url.split('/').at(-2));
    return [{placing:18},{placing:21}];
  };
  const snapshot=await collectTournaments('2026-12-05',fetchRows);
  assert.deepEqual(touched,['a','b']);
  assert.deepEqual(snapshot.events.map(({event,standings})=>topHalf(event,standings).map(r=>r.placing)),[[18],[18]]);
  await assert.rejects(collectTournaments('2026-12-05',async url=>{
    if (url.includes('?')) return events;
    throw Error('HTTP 403 fixture');
  }),/403/);
});

function row(id,date,sets) {
  return {id,eventId:id,date,sets,buildId:buildId(sets),compositionId:compositionId(sets,baseSpecies),source:{id}};
}
test('chronological splits exclude leaked compositions and retain weighted provenance',()=>{
  const rows=[row('a','2026-12-03',team),row('b','2026-12-04',[...team].reverse()),
    row('c','2026-12-07',[{...team[0],ability:'different'},...team.slice(1)])];
  const result=splitTournamentRows(rows,'2026-12-05','2026-12-06');
  assert.equal(result.splits.training.length,1);
  assert.equal(result.splits.training[0].weight,1);
  assert.equal(result.splits.training[0].occurrences.length,2);
  assert.equal(result.splits.holdout.length,0);
  assert.equal(result.crossSplitDuplicates[0].id,'c');
});

test('journal ignores incomplete writes and refuses concurrent append, stale inputs and tampering',context=>{
  const dir=temp(context);
  const first=openJournal(dir,{field:'v1'});
  const competing=openJournal(dir,{field:'v1'});
  fs.writeFileSync(path.join(dir,'.pending-fixture'),'{');
  first.append({phase:'training-complete'});
  assert.throws(()=>competing.append({phase:'duplicate'}),{code:'EEXIST'});
  assert.equal(openJournal(dir,{field:'v1'}).head.payload.phase,'training-complete');
  assert.throws(()=>openJournal(dir,{field:'v2'}),/Stale/);
  const step=path.join(dir,'step-000000.json');
  const record=JSON.parse(fs.readFileSync(step));
  fs.writeFileSync(step,JSON.stringify({...record,payload:{phase:'forged'}}));
  assert.throws(()=>openJournal(dir,{field:'v1'}),/Invalid checkpoint/);
});

test('inputs are durable content-addressed blobs and latency cannot change evidence identity',async context=>{
  const dir=temp(context);
  const first=await advanceCampaign(path.join(dir,'first'),config,field,deps);
  const other=await advanceCampaign(path.join(dir,'second'),config,field,{...deps,
    evaluate:async (_,__,seed,side)=>({seed,side,invalid_actions:0,terminal:true,outcome:'tie',latency_ms:33})});
  assert.equal(first.id,other.id);
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'first','manifest.json')));
  const blob=path.join(dir,'first','inputs',manifest.inputs.blobs.field+'.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(blob)),field);
  fs.writeFileSync(blob,'{}');
  await assert.rejects(advanceCampaign(path.join(dir,'first'),config,field,deps),/Altered campaign input/);
});

const field={format:FORMAT,regulation:'M-D',splits:{
  training:[row('training','2026-12-03',team)],
  development:[row('development','2026-12-06',[set('Dev'),...team.slice(1)])],
  holdout:[row('holdout','2026-12-08',[set('Blind'),...team.slice(1)])],
}};
const config={track:'discovery-competitive',generations:1,populationSize:2,repeats:1,
  limits:{training:8,development:4,holdout:4},initial:[[set('Starter'),...team.slice(1)],team],pool:[set('New')]};
test('training, frozen choice and holdout resume independently without double counting or promotion',async context=>{
  const dir=temp(context);
  const first=await advanceCampaign(dir,config,field,deps);
  assert.equal(first.payload.phase,'trained');
  assert(first.payload.lineage.some(row=>row.parent&&row.mutation));
  assert(first.payload.selection.rows.every(row=>row.opponent==='training'));
  const next=await advanceCampaign(dir,config,field,deps);
  assert.equal(next.payload.phase,'frozen');
  assert(next.payload.development.rows.every(row=>row.opponent==='development'));
  const interrupted={...deps,evaluate:async()=>{throw Error('injected interruption');}};
  await assert.rejects(advanceCampaign(dir,config,field,interrupted),/interruption/);
  const resumed=await advanceCampaign(dir,config,field,deps);
  assert.equal(resumed.payload.phase,'review');
  assert.equal(resumed.payload.status,'independent review required');
  assert(resumed.payload.comparison.rows.every(row=>row.opponent==='holdout'));
  assert.equal((await advanceCampaign(dir,config,field,interrupted)).id,resumed.id);
});

test('budget, split leakage and unresolved battles are rejected',async context=>{
  const dir=temp(context);
  await assert.rejects(advanceCampaign(dir,{...config,limits:{...config.limits,training:1}},field,deps),/budget/);
  const leaked={...field,splits:{...field.splits,holdout:[{...field.splits.holdout[0],eventId:'training'}]}};
  await assert.rejects(advanceCampaign(dir,config,leaked,deps),/leaks/);
  await assert.rejects(advanceCampaign(dir,config,field,{...deps,
    evaluate:async (_,__,seed)=>({seed,invalid_actions:0,terminal:false,outcome:'tie'})}),/unresolved/);
  assert(!fs.existsSync(path.join(dir,'step-000000.json')));
});

test('a manual decision records promotion or rejection against the exact frozen observed review',async context=>{
  const dir=temp(context);
  const observed={...field,observed:true};
  const qualified={...deps,evaluate:async (candidate,_,seed)=>({
    seed,invalid_actions:0,terminal:true,outcome:candidate.some(s=>s.species==='New')?'win':'loss',
  })};
  for (const disposition of ['reject','promote']) {
    const run=path.join(dir,disposition);
    await advanceCampaign(run,config,observed,qualified);
    await advanceCampaign(run,config,observed,qualified);
    const review=await advanceCampaign(run,config,observed,qualified);
    assert.equal(review.payload.comparison,null,'observed holdout remains unread by the simulator');
    const {incumbent,candidate}=review.payload;
    assert.notEqual(candidate,incumbent);
    const decision={disposition,reviewId:review.id,reviewer:'fixture reviewer',rationale:'fixture reason'};
    if (disposition==='promote') {
      await assert.rejects(advanceCampaign(run,config,observed,qualified,decision),/qualified independent/);
      decision.diagnostics='fixture external diagnostics reference';
      decision.evaluation={eligible_for_review:true,field_kind:'observed',split:'holdout',aa_passed:true,
        study_sha256:'a'.repeat(64),results_sha256:'b'.repeat(64),field_sha256:digest(observed),
        executables:{control:incumbent,candidate:'wrong'}};
      await assert.rejects(advanceCampaign(run,config,observed,qualified,decision),/exact frozen teams/);
      decision.evaluation.executables.candidate=candidate;
    }
    const result=await advanceCampaign(run,config,observed,qualified,decision);
    assert.equal(result.payload.incumbent,disposition==='promote'?candidate:incumbent);
    assert.equal(executableId(result.payload.incumbentSets),result.payload.incumbent);
    assert.equal((await advanceCampaign(run,config,observed,qualified,decision)).id,result.id);
    const successor={...config,priorDecision:result,initial:[result.payload.incumbentSets,
      result.payload.incumbent===executableId(team)?config.initial[0]:team]};
    assert.equal((await advanceCampaign(path.join(run,'successor'),successor,observed,qualified)).payload.phase,'trained');
    await assert.rejects(advanceCampaign(path.join(run,'invalid-successor'),
      {...successor,initial:[...successor.initial].reverse()},observed,qualified),/same-track incumbent/);
    await assert.rejects(advanceCampaign(run,config,observed,qualified,{...decision,rationale:'changed'}),/already reviewed/);
  }
});

test('arbitrary offline snapshots and incomplete archive manifests cannot claim observed intake',()=>{
  const hash='a'.repeat(64);
  const files={'events.json':hash,'event-a/details.html':hash,'event-a/standings.json':hash};
  const snapshot={source:'https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/47677374100',
    archiveEvidence:{files}};
  assert(observedProvenance(snapshot,['event-a']));
  assert(!observedProvenance(snapshot,['event-a','event-b']));
  assert(!observedProvenance({...snapshot,source:'https://example.org/snapshot'},['event-a']));
  assert(observedProvenance({...snapshot,source:LIMITLESS},['event-a']));
  assert(!observedProvenance({source:LIMITLESS},['event-a']));
  assert(observedProvenance({...snapshot,source:LIMITLESS},['event-a'],true));
});

test('research Stat Point budgets require six exact stat keys and 66 legal points',()=>{
  const spread={hp:32,atk:32,def:2,spa:0,spd:0,spe:0};
  assert(researchSpread(spread));
  assert(!researchSpread({...spread,atk:33,def:1}));
  assert(!researchSpread({...spread,atk:31}));
  const {spe,...others}=spread;
  assert(!researchSpread({...others,speed:spe}));
});

test('new run receipts preserve resume identity when executable evidence matches', async()=>{
  const {stableCertification}=await import('../research/md/persistent-evolution/core.mjs');
  const certificate={passed:true,format:FORMAT,resultReceipts:{battle:'old'},fingerprint:'a'.repeat(64),runId:'run1',
    dexManifestSha256:'b'.repeat(64),battleManifestSha256:'c'.repeat(64)};
  const compile={passed:true,stage:'compile',runId:'run1',fingerprint:certificate.fingerprint,
    evidence:{exitStatus:0,nodeVersion:'v24',outputs:{'index.js':'same'}}};
  const stable=stableCertification(certificate,compile);
  assert.deepEqual(stable,stableCertification({...certificate,runId:'run2',resultReceipts:{battle:'new'}},
    {...compile,runId:'run2'}));
  assert.notDeepEqual(stable,stableCertification(certificate,{...compile,evidence:{...compile.evidence,outputs:{'index.js':'different'}}}));
  assert.throws(()=>stableCertification(certificate,{...compile,runId:'another-run'}),/matching/);
});

test('explicitly incompatible and custom formats cannot borrow an M-D title',()=>{
  const event={id:'test-event',name:'Champions Regulation M-D',date:'2026-12-03',players:40,finished:true};
  assert(!mdEvent({...event,format:'gen9customgame'},'2026-12-07'));
  assert(!mdEvent({...event,customRules:['!Species Clause']},'2026-12-07'));
  assert(!mdEvent({...event,name:event.name+' custom rules'},'2026-12-07'));
});

test('public gender symbol is preserved through explicit species form id',()=>{
 assert.equal(publicSpeciesName({name:'Indeedee ♀',id:'indeedee-f'}),'indeedee-f');
 assert.equal(publicSpeciesName({name:'Basculegion ♀',id:'basculegion-f'}),'basculegion-f');
 assert.equal(publicSpeciesName({name:'Meowstic ♀',id:'meowstic-f'}),'meowstic-f');
 assert.equal(publicSpeciesName({name:'Indeedee ♂',id:'indeedee'}),'indeedee');
 assert.equal(publicSpeciesName({species:'Indeedee-F',name:'Indeedee ♀',id:'indeedee-f'}),'Indeedee-F');
 assert.equal(publicSpeciesName({name:'Regigigas',id:'regigigas'}),'Regigigas');
 assert.throws(()=>publicSpeciesName({name:'Indeedee ♀',id:'indeedee'}),/conflicting/);
 assert.throws(()=>publicSpeciesName({name:'Indeedee ♀'}),/missing/);
});
