import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fingerprint} from '../../arena/roster.mjs';
import {adapt,loadHistory} from './preview.mjs';

const sheet=JSON.parse(fs.readFileSync(new URL('../dec17/field.json',import.meta.url)))[0].teams[1]
 .map(([species,item,ability,,moves])=>({species,item,ability,moves}));
const key=fingerprint(sheet);
assert(key);
const teamHash='a'.repeat(64);
const original='team 1234';
const info={myTeam:sheet,oppTeam:sheet};
const names=indices=>indices.map(i=>sheet[i].species);
const rows=Array.from({length:8},(_,i)=>({trainer:'Reina',teamHash,fingerprint:key,
 own:names(i<4?[0,1]:[0,2]),foe:names([1,3]),outcome:i<4?'loss':'win'}));
const pick=(history,context=info)=>adapt(original,context,'Reina',teamHash,history);

test('exact fallback for absent, insufficient, wrong roster/team/trainer and weak evidence',()=>{
 for(const history of [null,[],rows.slice(1),rows.map(r=>({...r,teamHash:'b'.repeat(64)})),
  rows.map(r=>({...r,trainer:'Kaede'})),rows.map(r=>({...r,outcome:'tie'})),
  rows.map((r,i)=>i<4?{...r,foe:names([0,2])}:r),
  rows.map((r,i)=>i<2?{...r,own:names([1,2])}:r),
  rows.map((r,i)=>i===0?{...r,outcome:'win'}:i===4?{...r,outcome:'loss'}:i===5?{...r,outcome:'loss'}:r)]){
  assert.equal(pick(history),original);
 }
 assert.equal(pick(rows,{...info,oppTeam:sheet.slice(1)}),original);
 assert.equal(pick(rows,{...info,oppTeam:sheet.with(0,{...sheet[0],item:''})}),original);
});
test('both trainers can reorder only the chosen four',()=>{
 assert.equal(pick(rows),'team 1324');
 assert.equal(adapt(original,info,'Kaede',teamHash,rows.map(r=>({...r,trainer:'Kaede'}))),'team 1324');
 assert.equal(pick(rows.toReversed(),{...info,oppTeam:sheet.toReversed()}),'team 1324');
});
test('ledger checkpoint deduplicates sources and preserves opponent perspective',()=>{
 const openings=pair=>pair.map((species,position)=>({species,position}));
 const records=rows.map((r,i)=>({source:{run:'synthetic'},room:'synthetic-'+i,trainer:r.trainer,
  teamHash,format:'gen9championsvgc2026regmdots',outcome:r.outcome,reasons:[],
  observation:{schema:'synthetic.openings.v1',ownSide:'p2',rosterFingerprint:key,
   openings:{p2:openings(r.own),p1:openings(r.foe)}}}));
 const snapshot=loadHistory('--synthetic',[...records,{...records[0],source:{run:'copy'}}]);
 assert.equal(snapshot.length,8);
 assert.equal(pick(snapshot),'team 1324');
});
