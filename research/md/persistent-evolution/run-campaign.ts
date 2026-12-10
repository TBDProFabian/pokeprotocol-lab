import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {loadDex} from '../src/engine/load.ts';
import {validateTeam} from '../src/engine/sets.ts';
import {makeAssumption} from '../src/engine/priors.ts';
import {makePlayer} from '../src/engine/players.ts';
import {playBattle} from '../src/engine/battle.ts';
import {hash32} from '../src/engine/stats.ts';
import {assessSet,coherenceAdvisories} from './discovery_usage_gate.ts';
import {advanceCampaign} from './campaign.mjs';
import {FORMAT,compositionId,digest,researchSpread,stableCertification} from './core.mjs';

const [configFile,fieldFile,usageFile,certificateFile,journal,decisionFile]=process.argv.slice(2);
assert(journal,'Usage: node scripts/run-campaign.ts CONFIG FIELD USAGE|- CERTIFICATE JOURNAL_DIRECTORY [DECISION.json]');
assert.equal(FORMAT_ID,FORMAT,'M-D engine required');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const config=read(configFile), field=read(fieldFile), certificate=read(certificateFile);
const compilePath=path.join(path.dirname(certificateFile),'gate-compile.json');
const compileBytes=fs.readFileSync(compilePath);
assert.equal(createHash('sha256').update(compileBytes).digest('hex'),certificate.compileReceiptSha256,
  'Compile receipt bytes differ from the certificate');
const certification=stableCertification(certificate,JSON.parse(compileBytes.toString()));
assert.deepEqual(field.engine,PINS,'Field is not validated for this engine');
const usage=usageFile==='-'?null:read(usageFile);
assert(!config.track.startsWith('discovery-') ||
  (usage?.threshold===1 && usage.regulation==='M-D' && usage.format==='doubles'),'Require the pinned 1% M-D usage snapshot');
const dex=loadDex(), sd=PS.Dex.forFormat(FORMAT);
const baseSpecies=set=>sd.species.get(set.species).baseSpecies;
for (const opponents of Object.values(field.splits)) {
  assert(opponents.every(row=>row.compositionId===compositionId(row.sets,baseSpecies)), 'Field composition identity mismatch');
}
const validate=sets=>{
  if (!Array.isArray(sets)||sets.length!==6 || sets.some(set=>!Array.isArray(set.moves)||set.moves.length!==4||
      !researchSpread(set.evs))) return {ok:false,problems:['Invalid roster shape or Stat Points']};
  return validateTeam(sets);
};
const assume=makeAssumption(dex);
const evaluatorId=digest({format:FORMAT,pins:PINS,certification,usage:digest(usage),
  entrypoint:fs.readFileSync(new URL(import.meta.url),'utf8'),
  policy:['campaign.mjs','core.mjs','discovery_usage_gate.ts'].map(file=>digest(fs.readFileSync(new URL(file,import.meta.url),'utf8')))});
const head=await advanceCampaign(journal,config,field,{
  evaluatorId,evaluatorEvidence:{usage,certification,pins:PINS},baseSpecies,validate,
  advise:sets=>coherenceAdvisories(sets,move=>dex.getMove(move),baseSpecies),
  classifyUsage:set=>assessSet(set,usage,move=>dex.getMove(move)),
  evaluate(team,opponent,seed,side) {
    const p1=makePlayer({type:'heuristic'},dex,hash32(seed+'|p1'));
    const p2=makePlayer({type:'heuristic'},dex,hash32(seed+'|p2'));
    let invalid=0;
    const choose=PS.Battle.prototype.choose;
    PS.Battle.prototype.choose=function(...args) {
      const accepted=choose.apply(this,args);
      if (!accepted||args[1]==='default') invalid++;
      return accepted;
    };
    try {
      const result=playBattle({p1:side==='p1'?team:opponent,p2:side==='p2'?team:opponent,
        players:[p1.player,p2.player],assume:[assume,assume],seed});
      return {seed,invalid_actions:Math.max(invalid,result.p1.stats.invalid+result.p2.stats.invalid),
        terminal:result.endedBy==='win'||result.endedBy==='tie',
        outcome:result.endedBy==='tie'?'tie':result.winner===side?'win':'loss'};
    } finally {
      PS.Battle.prototype.choose=choose;
    }
  },
},decisionFile?read(decisionFile):null);
console.log(JSON.stringify({id:head.id,sequence:head.sequence,phase:head.payload.phase,generation:head.payload.generation}));
