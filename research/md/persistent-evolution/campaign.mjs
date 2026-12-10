import assert from 'node:assert/strict';
import {classifyTrack,digest,executableId,FORMAT,openJournal,tracks} from './core.mjs';

function positive(value) {
  return Number.isSafeInteger(value) && value>0;
}

function validateField(field) {
  assert.equal(field.format,FORMAT,'M-D field required');
  assert.equal(field.regulation,'M-D','M-D regulation required');
  const rows = Object.entries(field.splits).flatMap(([split,opponents])=>opponents.map(row=>({split,row})));
  assert.equal(new Set(rows.map(x=>x.row.id)).size,rows.length,'Repeat opponent ID');
  const events=new Map(),compositions=new Map();
  for (const {split,row} of rows) {
    for (const [index,key] of [[events,row.eventId],[compositions,row.compositionId]]) {
      assert(typeof key==='string'&&key.length>0,'Missing event or composition identity');
      assert(!index.has(key)||index.get(key)===split,'Field leaks across splits');
      index.set(key,split);
    }
  }
}

function chooseMutation(parent, pool, generation, index, eligible) {
  const ordered=pool.map(set=>({set,order:digest([generation,index,parent.id,set])}))
    .sort((a,b)=>a.order.localeCompare(b.order));
  for (const {set} of ordered) {
    for (let offset=0;offset<parent.sets.length;offset++) {
      const slot=(index+offset)%parent.sets.length;
      const sets=parent.sets.map((current,i)=>i===slot?set:current);
      const id=executableId(sets);
      if (id!==parent.id && eligible(sets)) return {id,sets,parent:parent.id,mutation:{slot,from:parent.sets[slot].species,to:set.species}};
    }
  }
  return null;
}

async function benchmark(population, opponents, repeats, seedset, split, evaluate) {
  const rows=[];
  for (const team of population) for (const opponent of opponents) {
    for (let i=0;i<repeats;i++) for (const side of ['p1','p2']) {
      const seed=digest([seedset,split,opponent.id,i]);
      const result=await evaluate(team.sets,opponent.sets,seed,side);
      assert(result.seed===seed && result.invalid_actions===0 && result.terminal===true &&
        ['win','tie','loss'].includes(result.outcome),'Invalid or unresolved battle; checkpoint not advanced');
      rows.push({opponent:opponent.id,event:opponent.eventId,seed,side,executable:team.id,
        invalid_actions:result.invalid_actions,terminal:result.terminal,outcome:result.outcome});
    }
  }
  const score={win:1,tie:.5,loss:0};
  const ranking=population.map(team=>({id:team.id,total:rows.filter(row=>row.executable===team.id)
    .reduce((sum,row)=>sum+score[row.outcome],0)})).sort((a,b)=>b.total-a.total||a.id.localeCompare(b.id));
  return {rows,ranking};
}

function recordDecision(journal, track, field, review, decision) {
  assert(['promote','reject'].includes(decision.disposition) && decision.reviewId===journal.head.id &&
    typeof decision.reviewer==='string' && decision.reviewer.trim() &&
    typeof decision.rationale==='string' && decision.rationale.trim(), 'Explicit reviewer, reason and current review required');
  if (decision.disposition==='promote') {
    const evaluation=decision.evaluation;
    assert(field.observed===true && evaluation?.eligible_for_review===true &&
      evaluation.field_kind==='observed' && evaluation.split==='holdout' &&
      evaluation.field_sha256===digest(field) && evaluation.aa_passed===true &&
      /^[0-9a-f]{64}$/.test(evaluation.results_sha256) &&
      /^[0-9a-f]{64}$/.test(evaluation.study_sha256) &&
      evaluation.executables?.control===review.incumbent &&
      evaluation.executables?.candidate===review.candidate &&
      review.candidate!==review.incumbent,
    'Promotion requires a qualified independent observed holdout report for these exact frozen teams');
    assert(typeof decision.diagnostics==='string'&&decision.diagnostics.trim(),
      'Promotion requires attributable independent diagnostics');
  }
  const incumbent=decision.disposition==='promote'?review.candidate:review.incumbent;
  return journal.append({phase:'decided',track,generation:review.generation,previousIncumbent:review.incumbent,incumbent,
    incumbentSets:review.teams.find(team=>team.id===incumbent).sets,candidate:review.candidate,decision});
}

export async function advanceCampaign(directory, config, field, dependencies, decision=null) {
  const {track,generations,populationSize,repeats,limits}=config;
  assert(tracks.includes(track)&&[generations,populationSize,repeats].every(positive),'Invalid campaign configuration');
  assert(Object.keys(field.splits).sort().join(',')==='development,holdout,training','Require three separately frozen splits');
  validateField(field);
  for (const [split,opponents] of Object.entries(field.splits)) {
    assert(opponents.length>0 && positive(limits?.[split]), 'Each split requires opponents and a battle budget');
    const capacity=split==='training'?populationSize*2:split==='development'?populationSize:2;
    assert(capacity*opponents.length*repeats*2<=limits[split], 'Per-step budget exceeded: '+split);
  }
  const eligible=sets=>classifyTrack(track,sets,dependencies).eligible;
  const initial=config.initial === 'training'
    ? [...new Map(field.splits.training.filter(row=>eligible(row.sets))
        .map(row=>[executableId(row.sets),row.sets])).values()].slice(0,populationSize)
    : config.initial;
  const pool=config.pool === 'training' ? field.splits.training.flatMap(row=>row.sets) : config.pool;
  assert(Array.isArray(initial)&&initial.length>=2&&initial.length<=populationSize&&populationSize>=2&&
    Array.isArray(pool)&&pool.length>0,'Campaign needs at least two starters and a nonempty pool');
  const starters=initial.map(sets=>({id:executableId(sets),sets}));
  assert(new Set(starters.map(row=>row.id)).size===starters.length && starters.every(team=>eligible(team.sets)), 'Invalid starters');
  if (config.priorDecision !== undefined) {
    const {id,payload,...record}=config.priorDecision;
    assert(id===digest({...record,payload}) && payload.phase==='decided' && payload.track===track &&
      payload.incumbent===starters[0].id && executableId(payload.incumbentSets)===starters[0].id,
    'Successor campaign must keep its reviewed same-track incumbent');
  }
  for (const opponents of Object.values(field.splits)) {
    assert(opponents.every(team=>dependencies.validate(team.sets).ok),'Illegal opponent in field');
  }
  assert(typeof dependencies.evaluatorId==='string'&&dependencies.evaluatorId.length>0,'Evaluator identity required');
  const manifest={schemaVersion:1,config,fieldHash:digest(field),evaluatorId:dependencies.evaluatorId};
  const journal=openJournal(directory,manifest,{field,evaluatorEvidence:dependencies.evaluatorEvidence??null});
  const previous=journal.head?.payload;
  const generation=previous?.generation??0;
  const seedset=journal.fingerprint;
  if (previous?.phase==='decided') {
    assert(!decision||digest(decision)===digest(previous.decision),'Campaign already reviewed');
    return journal.head;
  }
  if (previous?.phase==='review') return decision?recordDecision(journal,track,field,previous,decision):journal.head;
  assert(!decision,'Campaign must finish freezing before review');
  if (previous?.phase==='frozen') {
    // Holdout is used only on the frozen candidate and baseline. Outcome cannot affect population.
    const comparison=field.observed===true?null:
      await benchmark(previous.comparison,field.splits.holdout,repeats,seedset,'synthetic-holdout',dependencies.evaluate);
    return journal.append({phase:'review',generation,comparison,teams:previous.comparison,
      incumbent:previous.incumbent,candidate:previous.candidate,
      status:'independent review required',holdoutDigest:digest(field.splits.holdout),frozenRecord:journal.head.id});
  }
  if (generation===generations) {
    const population=previous.population;
    const development=await benchmark(population,field.splits.development,repeats,seedset,'development',dependencies.evaluate);
    const incumbent=starters[0];
    // The manifest's incumbent is always the fixed holdout comparator.
    const selected=population.find(t=>t.id===development.ranking[0].id);
    const comparison=selected.id===incumbent.id?[incumbent]:[incumbent,selected];
    return journal.append({phase:'frozen',generation,comparison,development,incumbent:incumbent.id,candidate:selected.id});
  }
  const parents=previous?.population??starters;
  const unique=new Map(parents.map(parent=>[parent.id,parent]));
  for (const [i,parent] of parents.entries()) {
    const child=chooseMutation(parent,pool,generation,i,eligible);
    if (child&&!unique.has(child.id)) unique.set(child.id,child);
  }
  const trials=[...unique.values()];
  const coherence=trials.map(team=>({id:team.id,advisories:dependencies.advise?.(team.sets)??[]}));
  const selection=await benchmark(trials,field.splits.training,repeats,seedset,'training-'+generation,dependencies.evaluate);
  const population=selection.ranking.slice(0,populationSize).map(row=>unique.get(row.id));
  return journal.append({phase:'trained',generation:generation+1,population,selection,coherence,
    lineage:trials.map(({id,parent,mutation})=>({id,parent:parent??null,mutation:mutation??null}))});
}
