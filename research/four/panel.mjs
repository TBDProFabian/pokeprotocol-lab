import assert from 'node:assert/strict';
import {panel} from '../archetype/panel.mjs';
import {classify} from '../archetype/classify.mjs';

// Keep five partners intact. Use no battle outcomes or policy scores.
export function holdout(){
 const folds=panel(), all=Object.values(folds).flat();
 const seen=new Set(all.map(x=>x.features.baseKey));
 return folds.test.map(({rows},index)=>{
  for(let offset=0;offset<6;offset++){
   const slot=(index+offset)%6;
   for(const donor of folds.test.slice(index+1).concat(folds.test.slice(0,index))){
    const next=rows.with(slot,donor.rows[slot]);
    if(new Set(next.map(r=>r[1])).size!==6)continue;
    const features=classify(next.map(([species,item,ability,,moves])=>({species,item,ability,moves})));
    if(!features||seen.has(features.baseKey))continue;
    seen.add(features.baseKey);
    return {phase:'test',index,rows:next,features};
   }
  }
  assert.fail('no fresh roster');
 });
}
