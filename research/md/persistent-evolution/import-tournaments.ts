import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {normalizeSet,statPointProblems,validateTeam} from '../src/engine/sets.ts';
import {ruleSpread} from '../src/engine/priors.ts';
import {FORMAT,digest,buildId,executableId,compositionId,splitTournamentRows} from './core.mjs';
import {collectTournaments,completionEvidence,mdEvent,topHalf,LIMITLESS} from './tournament-source.mjs';

const [input,output,asOf,trainingBefore,developmentBefore] = process.argv.slice(2);
const date = value => /^\d{4}-\d\d-\d\d$/.test(value) && new Date(value).toISOString().slice(0,10) === value;
assert(input && output && [asOf,trainingBefore,developmentBefore].every(date) &&
  trainingBefore < developmentBefore && developmentBefore < asOf,
  'Usage: node scripts/import-tournaments.ts SNAPSHOT.json|--limitless OUTPUT.json AS_OF TRAINING_BEFORE DEVELOPMENT_BEFORE');
assert.equal(FORMAT_ID,FORMAT,'M-D engine required');
const dex = loadDex();
const sd = PS.Dex.forFormat(FORMAT);
const snapshot = input === '--limitless' ? await collectTournaments(asOf) : JSON.parse(fs.readFileSync(input, 'utf8'));
assert(typeof snapshot.source === 'string' && snapshot.source.length > 0 &&
  snapshot.asOf === asOf && Array.isArray(snapshot.events),'Snapshot provenance does not match the declared date');
const rejected = [];
const rows = [];
const eventIds = new Set();
const ledger = [];
for (const {event,standings} of snapshot.events) {
  if (!mdEvent(event,asOf)) {
    rejected.push({eventId:event.id,reason:'unconfirmed M-D Champions event, wrong date or invalid metadata'});
    continue;
  }
  assert(!eventIds.has(event.id),'Duplicate event in snapshot: ' + event.id);
  eventIds.add(event.id);
  const top = topHalf(event,standings);
  const completion=completionEvidence(event,standings);
  if(!completion){
    rejected.push({eventId:event.id,reason:'completion unverified from status or full published standings'});
    continue;
  }
  const cutoff=Math.ceil(event.players/2);
  const published=new Set(top.map(row=>row.placing));
  ledger.push({eventId:event.id,date:event.date.slice(0,10),name:event.name,players:event.players,
    cutoff,completion,standingsRows:standings.length,eligibleRows:top.length,
    missingTopHalfPositions:Array.from({length:cutoff},(_,i)=>i+1).filter(placing=>!published.has(placing))});
  for (const [index,row] of top.entries()) {
    const source = {eventId:event.id,date:event.date.slice(0,10),placing:row.placing,players:event.players,
      standingsUrl:snapshot.source===LIMITLESS ? 'https://play.limitlesstcg.com/tournament/'+event.id+'/standings' : null,
      rowDigest:digest(row.decklist ?? null)};
    try {
      assert(Array.isArray(row.decklist) && row.decklist.length===6,'missing six-slot open team sheet');
      const inferredSlots=[];
      const sets=row.decklist.map((m,i)=>{
        const species=sd.species.get(m.species ?? m.name ?? m.id);
        const nature=sd.natures.get(m.nature);
        const ability=sd.abilities.get(m.ability);
        const moves=m.attacks ?? m.moves;
        const item=sd.items.get(m.item ?? '');
        assert(species.exists&&nature.exists&&ability.exists&&(item.exists||m.item==='')&&
          Array.isArray(moves)&&moves.length===4&&(m.level===undefined||m.level===50), 'unrecognized or incomplete public set');
        const set=normalizeSet({species:species.name,nature:nature.name,ability:ability.name,item:item.exists?item.name:'',
          gender:m.gender ?? '',moves:moves.map(move=>sd.moves.get(move).name),evs:m.statPoints});
        if (m.statPoints == null) {
          set.evs=ruleSpread(dex,set.species,set,dex.data.natures.find(n=>n.id===nature.id));
          inferredSlots.push(i+1);
        }
        assert(Object.keys(set.evs).length===6 && !statPointProblems(set.evs).length &&
          Object.values(set.evs).reduce((sum,value)=>sum+value,0)===66,'invalid Stat Point spread');
        return set;
      });
      const verdict=validateTeam(sets);
      assert(verdict.ok,verdict.problems.join('; '));
      const roster=compositionId(sets,set=>sd.species.get(set.species).baseSpecies);
      source.statPoints=inferredSlots.length?'inferred':'exact';
      source.inferredSlots=inferredSlots;
      rows.push({...source,id:event.id+':'+index,compositionId:roster,buildId:buildId(sets),
        executableId:executableId(sets),statPoints:inferredSlots.length?'inferred':'exact',inferredSlots,sets,source});
    } catch (error) {
      rejected.push({eventId:event.id,placing:row.placing,reason:String(error.message)});
    }
  }
}
assert(rows.length,'No validated top-half M-D teams; refusing to publish an empty field');
const result = {schemaVersion:1,format:FORMAT,regulation:'M-D',source:snapshot.source,asOf,
  engine:PINS,trainingBefore,developmentBefore,
  sourceDigest:digest(snapshot),
  observed:snapshot.source===LIMITLESS||Boolean(snapshot.archiveEvidence&&snapshot.source.startsWith('https://')),
  containsInferredSpreads:rows.some(row=>row.statPoints==='inferred'),archiveEvidence:snapshot.archiveEvidence??null,events:ledger,rejected,...splitTournamentRows(rows,trainingBefore,developmentBefore)};
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output,splits:Object.fromEntries(Object.entries(result.splits).map(([key,teams])=>[key,teams.length])),rejected:rejected.length}));
