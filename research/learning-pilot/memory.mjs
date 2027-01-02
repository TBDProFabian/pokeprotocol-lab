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
const tag=r=>r.prefer?'recommended':'deferred';
export const keys=r=>[r.phase+'/'+r.kind+'/'+tag(r),r.kind+'/'+tag(r),tag(r)];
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
export function decide(r,mode,bank){
 const base={pick:r.base,reason:'baseline'};
 if(!r.kind||mode==='A')return base;
 const reasoning=mode==='B'||mode==='D';
 const memory=mode==='C'||mode==='D';
 const lesson=memory&&keys(r).map(k=>bank.find(x=>x.accepted&&x.key===k)).find(Boolean);
 const apply=reasoning&&r.prefer;
 const benefit=lesson?.direction===1&&r.converged&&r.margin>=-.14;
 const use=lesson?benefit:apply;
 return {pick:use?r.choice:r.base,reason:lesson?'memory':apply?'reasoning':'baseline',
   key:lesson?.key,changedByMemory:Boolean(lesson)&&use!==apply};
}
