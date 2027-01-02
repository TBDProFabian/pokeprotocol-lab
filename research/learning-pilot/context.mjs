import assert from 'node:assert/strict';
export function partition(field){
 const groups=new Map();
 for(const f of field){
  if(!groups.has(f.event))groups.set(f.event,[]);
  groups.get(f.event).push(f.id);
 }
 const splits={train:[],verify:[],test:[]},target={train:.42,verify:.25,test:.33};
 for(const group of [...groups.values()].sort((a,b)=>b.length-a.length)){
  const k=Object.keys(target).sort((a,b)=>splits[a].length/target[a]-splits[b].length/target[b])[0];
  splits[k].push(...group);
 }
 for(const x of Object.values(splits))assert(x.length>0);
 return splits;
}
export const keys=r=>['goal/'+r.goal+'/'+r.kind,'phase/'+r.phase+'/'+r.kind,'action/'+r.kind];
function summarize(rows){
 const totals=new Map();
 for(const r of rows)totals.set(r.foe,(totals.get(r.foe)||0)+Number(r.trial)-Number(r.baseWin));
 const votes=[...totals.values()].map(Math.sign);
 return {cases:rows.length,rosters:totals.size,net:rows.reduce((s,r)=>s+Number(r.trial)-Number(r.baseWin),0),
  votes:votes.reduce((s,x)=>s+x,0),wins:votes.filter(x=>x>0).length,losses:votes.filter(x=>x<0).length};
}
export function reflect(records){
 const out=[];
 for(const key of new Set(records.flatMap(keys))){
  const s=summarize(records.filter(r=>keys(r).includes(key)));
  const direction=Math.sign(s.votes);
  if(s.rosters<4||Math.abs(s.votes)<2||direction*s.net<2)continue;
  out.push({key,direction,train:s});
 }
 return out;
}
export function validate(lessons,records){
 return lessons.map(l=>{
  const s=summarize(records.filter(r=>keys(r).includes(l.key)));
  const accepted=s.rosters>=3&&s.votes*l.direction>=1&&s.net*l.direction>=1;
  return {...l,verification:s,accepted};
 });
}

// A directional score uses only the simulated action contrast and two disjoint
// historical vote counts. Abstain on unverified keys or a solver that did not converge.
export function contextual(row,mode,bank){
 const base={pick:row.base,reason:'baseline'};
 if(!row.kind||!row.converged)return base;
 const lesson=keys(row).map(k=>bank.find(x=>x.accepted&&x.key===k)).find(Boolean);
 const raw=mode==='riskOnly'?0:(row.confidence>.55?row.margin:Math.min(0,row.margin));
 const evidence=lesson?Math.min(Math.abs(lesson.train.votes)/lesson.train.rosters,
   Math.abs(lesson.verification.votes)/lesson.verification.rosters):0;
 const adjustment=lesson?lesson.direction*Math.min(.25,evidence):0;
 const score=raw+adjustment;
 const use=score>.025&&row.margin>=-.14;
 return {pick:use?row.choice:row.base,score,adjustment,key:lesson?.key,
    reason:lesson?'calibration':'baseline',changedByMemory:use!==(raw>.025)};
}
