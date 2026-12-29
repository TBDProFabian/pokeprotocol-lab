// Exact, already-published, previously inspected December weekend snapshot.
// A benchmark, never an independent promotion panel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
export const WEEKEND_FIELD='data/md/observed/weekly/2026-12-25_to_2026-12-28-52406374025/field.json';
export const WEEKEND_DIGEST='b53e7e752cfeabccabac69eed625eb69595660faf252cf2adf1c378b561305c1';
export function weekendField(validate,base){
 const bytes=fs.readFileSync(WEEKEND_FIELD);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),WEEKEND_DIGEST,'weekend archive changed');
 const doc=JSON.parse(bytes);
 assert.equal(doc.regulation,'M-D');
 const field={train:[],select:[],test:[],excluded:[]},rosters=new Set(),events=new Map();
 let id=1000;
 for(const [from,to] of [['training','train'],['development','select'],['holdout','test']]){
  for(const row of doc.splits[from]){
   const team=structuredClone(row.sets);
   assert(validate(team).ok,'source native-legal sheet no longer valid');
   const roster=team.map(base).sort().join('|');
   assert(new Set(team.map(base)).size===6,'duplicate species within roster');
   if(rosters.has(roster)){field.excluded.push([row.id,'duplicate base-species roster']);continue;}
   rosters.add(roster);
   assert(!events.has(row.eventId)||events.get(row.eventId)===to,'event leakage');events.set(row.eventId,to);
   field[to].push({id:id++,day:Number(row.date.slice(-2)),event:row.eventId,url:row.standingsUrl+'#placing-'+row.placing,
      sourceRow:row.id,rowDigest:row.rowDigest,statPoints:row.statPoints,team,valid:true});
  }
 }
 assert.deepEqual([field.train.length,field.select.length,field.test.length],[40,16,68]);
 return field;
}
