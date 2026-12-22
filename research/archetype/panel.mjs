import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classify} from './classify.mjs';

// Source indices are internal seed coordinates. No participant names, URLs or event IDs.
export function panel(){
 const seen=new Set(),ots=new Set(),counts=new Map();
 const folds={fit:[],validation:[],test:[]};
 for(const file of ['field','check']){
  const events=JSON.parse(fs.readFileSync(new URL('../dec17/'+file+'.json',import.meta.url)));
  const sheets=events.flatMap(event=>event.teams);
  for(const [index,rows] of sheets.entries()){
   const sheet=rows.map(([species,item,ability,,moves])=>({species,item,ability,moves}));
   const features=classify(sheet);
   assert(features,'incomplete public sheet');
   const {baseKey,key,plan}=features;
   if(seen.has(baseKey))continue;
   assert(!ots.has(key),'OTS overlap');
   seen.add(baseKey);
   ots.add(key);
   const n=(counts.get(plan)??0)+1;
   counts.set(plan,n);
   const phase=file==='check'?'test':n%3===0?'validation':'fit';
   folds[phase].push({phase,index,rows,features});
  }
 }
 return folds;
}
