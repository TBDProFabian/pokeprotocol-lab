import assert from 'node:assert/strict';
import {assess,qualifies} from '../matchup-role-value/coverage.mjs';

const sum=a=>a.reduce((s,x)=>s+x,0);
const dot=(a,b)=>sum(a.map((x,i)=>x*b[i]));
const zeros=n=>Array(n).fill(0);
function mix(regret){
 const pos=regret.map(x=>Math.max(0,x)), total=sum(pos);
 return pos.map(x=>total?x/total:1/pos.length);
}
// One common player strategy. Each hypothetical enemy can condition on its
// own team. Uniform scenario weights represent assumptions, not forecasts.
export function solve(worlds){
 assert(worlds.length);
 const n=worlds[0].length;
 assert(n>0);
 for(const w of worlds)assert(w.length===n&&w.every(row=>row.length===2&&row.every(Number.isFinite)));
 const r=zeros(n),s=zeros(n),opp=worlds.map(()=>[0,0]),totals=worlds.map(()=>[0,0]);
 for(let t=1;t<=1024;t++){
  const p=mix(r),v=zeros(n);
  worlds.forEach((w,k)=>{
   const q=mix(opp[k]);
   const costs=q.map((_,j)=>dot(p,w.map(row=>row[j])));
   const cost=dot(q,costs);
   q.forEach((x,j)=>{opp[k][j]+=cost-costs[j];totals[k][j]+=x;});
   w.forEach((row,i)=>{v[i]+=dot(row,q)/worlds.length;});
  });
  const value=dot(p,v);
  p.forEach((x,i)=>{s[i]+=x;r[i]+=v[i]-value;});
  if(t>=32&&(t&(t-1))===0){
   const weights=s.map(x=>x/t),upper=zeros(n);
   let lower=0;
   worlds.forEach((w,k)=>{
    const q=totals[k].map(x=>x/t);
    w.forEach((row,i)=>{upper[i]+=dot(row,q)/worlds.length;});
    lower+=Math.min(...q.map((_,j)=>dot(weights,w.map(row=>row[j]))))/worlds.length;
   });
   const gap=Math.max(...upper)-lower;
   assert(Number.isFinite(gap)&&gap>=-1e-9);
   if(gap<=.01||t===1024)return {weights,iterations:t,gap,converged:gap<=.01,lower};
  }
 }
}
function inspect(d){
 const {original,trial,reason}=d.portfolio;
 assert.equal(d.scenarios.length,12);
 assert.equal(new Set(d.scenarios.map(w=>JSON.stringify([w.profile,w.selection]))).size,12);
 assert.deepEqual(original.slice(0,3),trial.slice(0,3));
 for(const list of [original,trial]){
  assert(list.length===4&&new Set(list).size===4&&list[0]===d.base.choice);
  assert(list.every(x=>typeof x==='string'&&x.length));
 }
 assert.equal(!!reason,original[3]!==trial[3]);
 if(reason){assert.equal(reason.added,trial[3]);assert.equal(reason.removed,original[3]);}
 const choices=[...new Set([...original,...trial])],byChoice=new Map(choices.map(c=>[c,[]]));
 const cells=new Map(),key=(...x)=>JSON.stringify(x);
 for(const {world,enemy,sample,choice,support} of d.traces){
  const id=key(world,enemy,sample,choice);
  assert(!cells.has(id)&&Number.isFinite(support)&&byChoice.has(choice));
  assert(typeof enemy==='string'&&enemy.length);
  cells.set(id,support);
 }
 assert.equal(cells.size,48*choices.length);
 const worlds=d.scenarios.map(({id,profile},i)=>{
  assert(id===i&&profile===i%2);
  const replies=[...new Set(d.traces.filter(t=>t.world===id).map(t=>t.enemy))].sort();
  assert.equal(replies.length,2);
  return choices.map(choice=>replies.map(enemy=>sum([0,1].map(sample=>{
   const support=cells.get(key(id,enemy,sample,choice));
   assert(Number.isFinite(support));
   byChoice.get(choice).push({world:id,enemy,sample,support});
   return support;
  }))/2));
 });
 function compare(list,expected){
  const scores=list.slice(1).map(c=>assess(byChoice.get(c),byChoice.get(list[0]),c,'support'))
    .sort((a,b)=>b.mean-a.mean||a.choice.localeCompare(b.choice));
  assert.deepEqual(scores,expected);
  const result=solve(worlds.map(w=>list.map(c=>w[choices.indexOf(c)])));
  return {...result,choices:list.slice(),eligible:scores.filter(qualifies).map(x=>x.choice)};
 }
 const control=compare(original,d.control),candidate=compare(trial,d.support);
 assert.equal(control.eligible[0],d.controlAlternative?.choice);
 assert.equal(candidate.eligible[0],d.alternative?.choice);
 const added=reason&&d.support.find(s=>s.choice===reason.added);
 return {control,candidate,lesson:added?{goals:[...reason.goals].sort(),mean:added.mean,
  worst:added.worst,passed:qualifies(added)}:null};
}
// Separate return value. No mutable references into the caller's decision.
export function observe(d,mode='off'){
 if(mode==='off')return null;
 if(mode!=='shadow')throw Error('unsupported mode');
 if(!d?.portfolio)return {status:'unavailable'};
 try{return {status:'ok',...inspect(d)};}
 catch(error){if(process.env.FROSLASS_STRICT==='1')throw error;return {status:'invalid-evidence'};}
}
// Offline review only. Exclude the entire query family and exact root.
// Prefer contrasting examples then larger downside. Never apply a stored move.
export function recall(records,query){
 if(!query.lesson)return [];
 const match=x=>x.version===query.version&&x.root!==query.root&&x.family!==query.family&&
  x.lesson&&JSON.stringify(x.lesson.goals)===JSON.stringify(query.lesson.goals);
 const seen=new Set(),out=[];
 for(const x of records.filter(match).sort((a,b)=>Number(b.lesson.passed!==query.lesson.passed)-Number(a.lesson.passed!==query.lesson.passed)||a.lesson.worst-b.lesson.worst||a.root.localeCompare(b.root))){
  if(seen.has(x.family)||seen.has(x.root))continue;
  seen.add(x.family);seen.add(x.root);
  out.push({root:x.root,lesson:structuredClone(x.lesson)});
  if(out.length===3)break;
 }
 return out;
}
