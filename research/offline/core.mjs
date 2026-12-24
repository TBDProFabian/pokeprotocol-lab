import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assessSet,key} from '../shared/discovery_usage_gate.ts';
import {classifyTrack,researchSpread} from '../md/persistent-evolution/core.mjs';
export const hash=s=>createHash('sha256').update(s.trim()).digest('hex');
export function review(paste,records,date){
 const r=records.find(x=>x.sha===hash(paste));
 if(!r)return null;
 const age=(Date.parse(date)-Date.parse(r.date))/86400000;
 assert(r.source==='https://pokesynergy.app/'&&r.format==='M-D Doubles'&&r.version&&
   Number.isInteger(age)&&age>=0&&age<=7&&r.checked===20&&
   new Set(r.threats).size===r.threats.length&&r.threats.length+r.mitigated===r.checked&&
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
export function split(inputs,base){
 const used=new Set(),sources=new Set(),events=new Map(),result={train:[],select:[],test:[],excluded:[]};
 for(const f of inputs){
  assert(!sources.has(f.url)&&/^https:\/\/champforge\.app\/en\/tournaments\/\w+$/.test(f.url),'missing or duplicate source');
  sources.add(f.url);
  assert(Number.isInteger(f.day)&&f.day>=1&&f.day<=31&&f.event);
  const fold=f.day<=20?'train':f.day===21?'select':'test';
  assert(!events.has(f.event)||events.get(f.event)===fold,'event leakage');events.set(f.event,fold);
 }
 for(const f of [...inputs].sort((a,b)=>a.day-b.day||a.id-b.id)){
  const k=f.team?.map(base).sort().join('|');
  if(!f.valid||used.has(k)){result.excluded.push([f.id,f.valid?'duplicate six':'invalid sheet']);continue}
  used.add(k);result[events.get(f.event)].push(f);
 }
 for(const name of ['train','select','test'])assert(result[name].length>0,'empty '+name);
 return result;
}
export function verdict({pre,post,replay,independent,usageOK,paired,stress,standard}){
 const gates={pre,post,replay,independent,usageOK,paired,stress,standard};
 const missing=Object.keys(gates).filter(k=>gates[k]!==true);
 return {missing,status:missing.length?'PROVISIONAL':'READY FOR REVIEW'};
}
export function defenseGaps(record){
 return new Set(record ? record.defense.split(' and ').map(s=>s.trim()).filter(Boolean) : []);
}
