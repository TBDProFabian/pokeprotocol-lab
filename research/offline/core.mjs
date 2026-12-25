import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assessSet,key} from '../shared/discovery_usage_gate.ts';
import {classifyTrack,researchSpread} from '../md/persistent-evolution/core.mjs';
export const hash=s=>createHash('sha256').update(s.trim()).digest('hex');
export function review(paste,records,date){
 const matching=records.filter(x=>x.sha===hash(paste));
 if(!matching.length)return null;
 // A refreshed review supersedes an older exact review, never a future-dated one.
 const asOf=Date.parse(date);
 const r=matching.filter(x=>Date.parse(x.date)<=asOf)
  .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
 assert(r,'invalid or stale external review');
 const age=(asOf-Date.parse(r.date))/86400000;
 assert(r.source==='https://pokesynergy.app/'&&r.format==='M-D Doubles'&&r.version&&
   Number.isInteger(age)&&age>=0&&age<=7&&r.checked===20&&
   new Set(r.threats).size===r.threats.length&&Number.isInteger(r.mitigated)&&r.mitigated>=0&&
   Number.isInteger(r.neutral??0)&&(r.neutral??0)>=0&&(r.unavailable??0)===0&&
   r.threats.length+r.mitigated+(r.neutral??0)===r.checked&&
   ((r.neutral??0)===0||(Array.isArray(r.neutralNames)&&r.neutralNames.length===r.neutral&&
    new Set([...r.threats,...r.neutralNames]).size===r.threats.length+r.neutral))&&
   ['defense','offense','speed','partner','damage'].every(k=>typeof r[k]==='string'&&r[k].trim().length>5),
   'invalid or stale external review');
 return r;
}
export function usageOf(field){
 assert(field.length);
 const usage={species:{},sets:{}},counts={};
 for(const {team} of field)for(const s of team){
  const name=key(s.species),p=counts[name]??={n:0,move:{},ability:{},nature:{}};
  p.n++;
  for(const kind of ['move','ability','nature'])for(const v of kind==='move'?s.moves:[s[kind]]){
   const k=key(v);p[kind][k]=(p[kind][k]||0)+1;
  }
 }
 for(const [name,p] of Object.entries(counts)){
  usage.species[name]=100*p.n>=field.length?'active':'low';
  const profile=usage.sets[name]={};
  for(const kind of ['move','ability','nature']){
   profile[kind]=Object.fromEntries(Object.entries(p[kind]).map(([k,v])=>[k,100*v>=p.n?'active':'low']));
  }
 }
 return {usage,counts,n:field.length};
}
export function admission(track,sets,usage,validate,baseSpecies,move){
 if(sets.length!==6||!sets.every(s=>researchSpread(s.evs)))return {eligible:false,reason:'spread'};
 return classifyTrack(track,sets,{validate,baseSpecies,classifyUsage:s=>assessSet(s,usage,move)});
}
const validSource=url=>typeof url==='string'&&(
 /^https:\/\/champforge\.app\/en\/tournaments\/\w+$/.test(url)||
 /^https:\/\/hoohbattletower\.com\/tournaments\/M-D\/online\/\d+#rank-[1-8]$/.test(url));
// A Ho-Oh event identity is the unfragmented tournament URL, not its rank or local label.
const eventSource=url=>typeof url==='string'&&/^https:\/\/hoohbattletower\.com\/tournaments\/M-D\/online\/\d+(?:#rank-[1-8])?$/.test(url)?url.split('#')[0]:null;
export function priorExposure(events){
 return events.flatMap(e=>[...e.teams.map(t=>t.map(row=>row[0])),...e.topHalf].map((six,i)=>({
  id:'historical:'+e.url+':'+i,event:'HT'+e.url.split('/').at(-1),url:e.url,rows:six.map(s=>[s])
 })));
}
export function independentPanel(inputs,known,base,date){
 // Age is irrelevant within this regulation. The weekly snapshot is frozen; never add the
 // validation panel to training or selection, even when its events predate those folds.
 const cutoff=Number(date.slice(-2));
 assert(/^2026-12-\d\d$/.test(date)&&cutoff>=2&&cutoff<=31,'invalid M-D as-of date');
 assert(inputs.length>0&&inputs.length<=100,'empty or oversized independent panel');
 const events=new Set(known.map(f=>f.event)),ids=new Set(known.map(f=>f.id)),sources=new Set(known.map(f=>f.url));
 const roster=f=>(f.team??f.rows.map(([species])=>({species}))).map(base).sort().join('|');
 const used=new Set(known.map(roster)),priorEventSources=new Set(known.map(f=>eventSource(f.url)).filter(Boolean));
 const labelsBySource=new Map(),sourcesByLabel=new Map();
 for(const f of inputs){
  assert(Number.isInteger(f.day)&&f.day>=2&&f.day<=cutoff,'outside the active regulation or future dated');
  assert(Number.isInteger(f.id)&&!ids.has(f.id)&&validSource(f.url)&&!sources.has(f.url),'reused or invalid source');
  assert(typeof f.event==='string'&&f.event&&!events.has(f.event),'reused event');
  const source=eventSource(f.url);
  if(source){
   assert(!priorEventSources.has(source),'previously exposed canonical tournament');
   assert(!labelsBySource.has(source)||labelsBySource.get(source)===f.event,'tournament aliased across labels');
   assert(!sourcesByLabel.has(f.event)||sourcesByLabel.get(f.event)===source,'event label spans distinct tournaments');
   labelsBySource.set(source,f.event);sourcesByLabel.set(f.event,source);
  }
  assert(f.valid===true&&f.team.length===6&&new Set(f.team.map(base)).size===6,'invalid independent sheet');
  const k=roster(f);assert(!used.has(k),'reused roster');
  ids.add(f.id);sources.add(f.url);used.add(k);
 }
 return [...inputs].sort((a,b)=>a.day-b.day||a.id-b.id);
}
export function split(inputs,base){
 const ids=new Set(),used=new Set(),sources=new Set(),events=new Map(),canonical=new Map(),sourceForLabel=new Map(),result={train:[],select:[],test:[],excluded:[]};
 for(const f of inputs){
  assert(Number.isInteger(f.id)&&!ids.has(f.id));ids.add(f.id);
  assert(!sources.has(f.url)&&validSource(f.url),'missing or duplicate source');
  sources.add(f.url);
  assert(Number.isInteger(f.day)&&f.day>=1&&f.day<=31&&f.event);
  const fold=f.day<=20?'train':f.day===21?'select':'test';
  assert(!events.has(f.event)||events.get(f.event)===fold,'event leakage');events.set(f.event,fold);
  const source=eventSource(f.url);
  if(source){
   assert(!canonical.has(source)||canonical.get(source)===f.event,'tournament aliased across labels');
   assert(!sourceForLabel.has(f.event)||sourceForLabel.get(f.event)===source,'event label spans distinct tournaments');
   canonical.set(source,f.event);sourceForLabel.set(f.event,source);
  }
 }
 for(const f of [...inputs].sort((a,b)=>a.day-b.day||a.id-b.id)){
  const k=f.team?.map(base).sort().join('|');
  if(!f.valid||used.has(k)){result.excluded.push([f.id,f.valid?'duplicate six':'invalid sheet']);continue}
  used.add(k);result[events.get(f.event)].push(f);
 }
 for(const name of ['train','select','test'])assert(result[name].length>0,'empty '+name);
 return result;
}
export function defenseGaps(record){
 return new Set(record ? record.defense.split(' and ').map(s=>s.trim()).filter(Boolean) : []);
}

// Allocate once, before screening. All arms and stress interventions reuse the same plan.
export function seedPlan(mode,trainCount,seedFrom){
 const schedule={},owners=new Map(),collisions=[];
 for(const [phase,count] of Object.entries({screen:trainCount,offspring:trainCount,selection:160,holdout:200,featured:20})){
  for(let i=0;i<count;i++){
   const label=['master-md-v1',mode,phase,i].join('|');
   for(let retry=0;;retry++){
    assert(retry<128,'native seed space exhausted: '+label);
    const seed=retry?label+'|retry-'+retry:label;
    const token=seedFrom(seed).join();
    if(owners.has(token)){
     collisions.push({seed,prior:owners.get(token),token});
     continue;
    }
    owners.set(token,seed);schedule[label]={seed,token};break;
   }
  }
 }
 return {schedule,collisions};
}
