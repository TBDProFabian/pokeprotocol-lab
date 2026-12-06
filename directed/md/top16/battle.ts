import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {normalizeSet,validateTeam} from '../src/engine/sets.ts';
const read = path => JSON.parse(fs.readFileSync('../'+path,'utf8'));
const dex = loadDex(), sd = PS.Dex.forFormat(FORMAT_ID);
assert(read('reports/md/migration-certification.json').passed);
const out = '../reports/md-cut/';
const shard = Number(process.env.SHARD), shards = Number(process.env.SHARDS);
const entrants = read('reports/md-cut/entrants.json');
const discovery = read('discovery/reports/discovery-v3/evolution-final.json').winner.sets;
const commander = read('commander/reports/commander-beta/shortlist.json').finalists.find(t=>t.id==='role-seed-1-0-3').sets;
const stats = ['hp','atk','def','spa','spd','spe'];
const usage = read('spread-source.json');
function spread(p,species){
 const entries = Object.entries(usage[species]?.Spreads ?? {}).sort((a,b)=>Number(b[1])-Number(a[1]));
 for(const [key] of entries){
  const [nature,values] = key.split(':');
  if(nature!==p.nature||!values) continue;
  const points=values.split('/').map(Number);
  if(points.length===6 && points.every(v=>Number.isInteger(v)&&v>=0&&v<=32)&&points.reduce((a,b)=>a+b,0)===66)
   return {evs:Object.fromEntries(stats.map((k,i)=>[k,points[i]])),source:'published same-nature spread, '+process.env.SPREAD_SCOPE};
 }
 // Sheets omit SP. A deterministic estimate is identified separately from measured usage.
 const attacks=p.attacks.map(m=>sd.moves.get(m).category);
 const power=attacks.filter(c=>c==='Physical').length>attacks.filter(c=>c==='Special').length?'atk':'spa';
 const nature=sd.natures.get(p.nature);
 const primary=nature.plus??power;
 const second=primary==='hp'?power:(primary==='spe'?power:'hp');
 const last=stats.find(k=>k!==primary&&k!==second&&k!==nature.minus&&['spe','def','spd'].includes(k));
 return {evs:{[primary]:32,[second]:32,[last]:2},source:'modeled SP, no published matching spread'};
}
const exclusions=[], field=[];
for(const row of entrants){
 const sources=[];
 const sets=row.roster.map(p=>{
  const species=sd.species.get(p.id).name;
  const spec=spread(p,species);
  sources.push(spec.source);
  return normalizeSet({species,level:50,nature:p.nature,item:p.item??'',ability:p.ability,moves:p.attacks,evs:Object.fromEntries(stats.map(k=>[k,spec.evs[k]??0]))});
 });
 const result=validateTeam(sets);
 if(!result.ok){exclusions.push({id:row.id,problems:result.problems});continue;}
 field.push({id:row.id,sets,sources});
}
assert(field.length>0 && validateTeam(discovery).ok && validateTeam(commander).ok);
if(shard===0){
 fs.writeFileSync(out+'validated.json',JSON.stringify(field));
 fs.writeFileSync(out+'excluded.json',JSON.stringify(exclusions));
}
const report=fs.openSync(out+'battles-'+shard+'.jsonl','w');
let index=0, games=0;
function fixture(a,b){
 if(index++%shards!==shard)return;
 const seed='md-top16-v1|'+a.id+'|'+b.id;
 for(const [home,away] of [[a,b],[b,a]]){
  const agents=['p1','p2'].map(side=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+side),undefined));
  const r=playBattle({p1:home.sets,p2:away.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:false});
  const invalid=r.p1.stats.invalid+r.p2.stats.invalid;
  const winner=r.winner==='p1'?home.id:r.winner==='p2'?away.id:null;
  fs.writeSync(report,JSON.stringify({home:home.id,away:away.id,seed,winner,endedBy:r.endedBy,invalid,leads:[r.p1.leads,r.p2.leads],four:[r.p1.brought,r.p2.brought]})+'\n');
  games++;
 }
}
for(const t of field){
 fixture({id:'Discovery',sets:discovery},t);
 fixture({id:'Commander',sets:commander},t);
}
for(const [i,t] of field.entries())for(let j=i+1;j<field.length;j++)fixture(t,field[j]);
fs.closeSync(report);
console.log({published:entrants.length,validated:field.length,exclusions:exclusions.length,shard,games});
