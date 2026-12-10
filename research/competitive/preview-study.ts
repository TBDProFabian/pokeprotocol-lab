// Offline, bounded preview experiment on a frozen field. No policy replacement.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {playBattle, type PreviewInfo} from '../src/engine/battle.ts';
import {importTeam, validateTeam} from '../src/engine/sets.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32, rng} from '../src/engine/stats.ts';
import {analyzePreview} from '../src/engine/policy/preview.ts';
import {encodePreview} from '../src/engine/policy/actions.ts';

const [studyPath, studyHash, fieldPath, teamPath, tracePath, modelPath] = process.argv.slice(2);
const read = (path: string) => JSON.parse(fs.readFileSync(path, 'utf8'));
const study = read(studyPath);
const field = read(fieldPath);
const model = modelPath ? read(modelPath) : null;
if (model) assert.equal(model.schema, 'pokeprotocol.lead-calibration.v1');
const opponents = field.splits[study.split];
const roster = importTeam(fs.readFileSync(teamPath, 'utf8'));
assert(validateTeam(roster).ok, 'control failed team validation');
const dex = loadDex();
const zero = {hp:0, atk:0, def:0, spa:0, spd:0, spe:0};
const stableHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const trace = fs.openSync(tracePath, 'wx');

function sharedExposure(info: PreviewInfo, pair: number[]) {
 const types = pair.map(i => dex.getSpecies(info.myTeam[i].species).types);
 const opponents = info.oppTeam.flatMap(s => dex.getSpecies(s.species).types);
 return [...new Set(opponents)].filter(type => types.every(t => dex.effectiveness(type, t) > 1));
}

function calibratedPrior(info: PreviewInfo, pair: number[]) {
 if (!model) return 0;
 return pair.reduce((sum, i) => {
  const [led, shown] = model.counts[info.myTeam[i].species] ?? [0, 0];
  return sum + Math.log((led + 1) / (shown + 3));
 }, 0);
}

for (const opponent of opponents) {
 assert.equal(study.opponents[opponent.id], opponent.eventId);
 assert(validateTeam(opponent.sets).ok, 'opponent failed team validation');
 for (const seed of study.seeds) for (const side of study.sides) for (const variant of ['control','candidate','aa']) {
  const battleSeed = 'preview-v1|'+opponent.id+'|'+seed;
  const playerSeeds = ['p1','p2'].map(s => hash32(battleSeed+'|'+s));
  const agents = playerSeeds.map(s => makePlayer({type:'heuristic'}, dex, s));
  const index = side === 'p1' ? 0 : 1;
  const players = agents.map(a => a.player);
  const base = players[index];
  const latencies = [];
  let selection;
  players[index] = {name:base.name, choose(view, ctx) {
   const start = performance.now();
   const choice = base.choose(view, ctx);
   latencies.push(performance.now() - start);
   return choice;
  }, preview(info) {
   const t0 = performance.now();
   const control = base.preview(info);
   const controlMs = performance.now()-t0;
   const candidateStart = performance.now();
   const u = rng(playerSeeds[index])();
   const publicInfo = {...info, oppTeam: info.oppTeam.map(s => ({...s, evs:zero}))};
   const analysis = analyzePreview(dex, publicInfo, u);
   assert.equal(encodePreview(analysis.chosen),control,'diagnostic must reproduce frozen baseline preview');
   const analysisMs = performance.now()-candidateStart;
   if (!selection) {
    const altered = {...publicInfo, oppTeam: publicInfo.oppTeam.map(s => ({...s, evs:{...zero, atk:32}}))};
    assert.deepEqual(analyzePreview(dex, altered, u),analysis,'hidden stat points changed preview scores');
   }
   const rankStart = performance.now();
   const ranked = analysis.leadScores.map(({pair,score}) => {
    const exposure = sharedExposure(publicInfo, pair);
    const prior = calibratedPrior(publicInfo, pair);
    return {pair,score,exposure,prior,candidateScore:score-.14*exposure.length+.06*prior};
   });
   const candidate = [...ranked].sort((a,b) => b.candidateScore-a.candidateScore)[0];
   const selected = variant === 'candidate'
    ? [...candidate.pair, ...analysis.chosen.filter(i => !candidate.pair.includes(i))]
    : analysis.chosen;
   assert.equal(new Set(selected).size,4);
   assert.deepEqual([...selected].sort(),[...analysis.chosen].sort());
   const bringIndex = analysis.brings.findIndex(bring => [...bring].sort().join() === [...selected].sort().join());
   selection = {species:info.myTeam.map(s=>s.species),opposingSpecies:info.oppTeam.map(s=>s.species),
    selected,baseline:analysis.chosen,bringProbability:analysis.myStrategy[bringIndex],opponentBringStrategy:analysis.oppStrategy,
    leadScoreGap:ranked[0].score-ranked[1].score,ranked};
   latencies.push(variant === 'candidate' ? analysisMs+performance.now()-rankStart : controlMs);
   return encodePreview(selected);
  }};
  const choose = PS.Battle.prototype.choose;
  let rejected = 0, defaults = 0;
  let acceptedPreview;
  PS.Battle.prototype.choose = function(s, input) {
   if (input === 'default') defaults++;
   const battleSide = this.getSide(s);
   const chooseSide = battleSide.choose;
   if(s===side&&input.startsWith('team ')){
    const original = [...battleSide.pokemon];
    battleSide.choose = function(action){
     const accepted = chooseSide.call(this,action);
     if(accepted)acceptedPreview=this.choice.actions.map(a=>original.indexOf(a.pokemon));
     return accepted;
    };
   }
   try {
    const ok = choose.call(this,s,input);
    if (!ok) rejected++;
    return ok;
   } finally {
    battleSide.choose = chooseSide;
   }
  };
  let result;
  try {
   result = playBattle({p1:side==='p1'?roster:opponent.sets,p2:side==='p1'?opponent.sets:roster,
    players,assume:agents.map(a=>a.assume),seed:battleSeed,keepLog:true,maxTurns:180});
  } finally {
   PS.Battle.prototype.choose = choose;
  }
  assert(selection);
  assert.deepEqual(acceptedPreview,selection.selected,'native choice differed from submitted preview');
  const commanderActivated = result.log.some(line => line.startsWith('|-activate|'+side) && line.includes('Commander'));
  const row = {
   opponent:opponent.id,event:opponent.eventId,seed,side,variant,study_sha256:studyHash,policy_sha256:study.policy_sha256[variant],
   terminal:result.endedBy,outcome:result.winner===side?1:result.winner?0:.5,
   invalid_actions:rejected,defaults,latency_ms:Math.max(...latencies),
   trace_sha256:stableHash(result.log.filter(line => !line.startsWith('|t:|'))),selection,commanderActivated,
  };
  fs.writeSync(trace, JSON.stringify(row)+'\n');
 }
}
fs.closeSync(trace);
