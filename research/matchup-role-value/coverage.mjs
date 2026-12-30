// Pure coverage aggregation. Matrix rows are surviving responders; columns
// are surviving targets. No species weights, outcomes, or learned cutoffs.
export const round=x=>Math.round(x*1e6)/1e6;
export const mean=xs=>xs.length?xs.reduce((n,x)=>n+x,0)/xs.length:0;
export function coverage(matrix,responders,targets){
 if(matrix.length!==responders.length||matrix.some(r=>r.length!==targets.length||r.some(x=>!Number.isFinite(x)||x<0||x>1)))throw Error('invalid response matrix');
 const answers=targets.map((target,j)=>{
  const ordered=responders.map((species,i)=>({species,strength:matrix[i][j]})).sort((a,b)=>b.strength-a.strength||a.species.localeCompare(b.species));
  const best=ordered[0]??{species:null,strength:0},backup=ordered[1]??{species:null,strength:0};
  // A backup is worth less than the first viable answer; avoid counting
  // every redundant responder as an independent strategic win condition.
  return {target,best:{...best,strength:round(best.strength)},backup:{...backup,strength:round(backup.strength)},value:round(best.strength+0.25*backup.strength)};
 });
 return {value:round(mean(answers.map(x=>x.value))),answers};
}
// Identical predeclared risk gates for both scoring objectives.
export function assess(c,baseline,choice,field){
 if(c.length!==48||baseline.length!==48)throw Error('incomplete paired grid');
 const deltas=c.map((x,i)=>{const b=baseline[i];if(x.world!==b.world||x.enemy!==b.enemy||x.sample!==b.sample)throw Error('unpaired cell');return x[field]-b[field];});
 const worst=deltas.slice().sort((a,b)=>a-b);
 const worlds=Array.from({length:12},(_,i)=>round(mean(deltas.filter((_,j)=>c[j].world===i))));
 return {choice,mean:round(mean(deltas)),worst:round(worst[0]),lowerQuartileMean:round(mean(worst.slice(0,12))),positive:deltas.filter(v=>v>0.001).length,worlds};
}
export function qualifies(x){
 return x.mean>=0.15&&x.positive>=30&&x.lowerQuartileMean>=-0.5&&x.worst>=-1.5&&x.worlds.every(v=>v>=-0.1);
}
