// Offline Discovery follow-up. The December weekend panel is already exposed:
// results are descriptive benchmarks only, never independent certification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {hash32} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {key} from '../shared/discovery_usage_gate.ts';
import {researchSpread,FORMAT} from '../md/persistent-evolution/core.mjs';
import {weekendField,WEEKEND_DIGEST} from '../offline/weekend.mjs';
import {admission,usageOf,hash} from '../offline/core.mjs';

const out='reports/offline/discovery/';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const save=(name,v)=>fs.writeFileSync(out+name+'.json',JSON.stringify(v)+'\n',{flag:'wx'});
const print=(label,v)=>console.log('SALAMENCE',label,JSON.stringify(v));
fs.mkdirSync(out,{recursive:true});
assert(json('reports/md/migration-certification.json').passed);
assert.equal(json('reports/md/migration-certification.json').format,FORMAT);
assert.equal(json('data/md/discovery-mode.json').mode,'competitive');
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex(),data=json('data/md/dex.json');
const index=new Map(data.species.map(s=>[s.id,s]));
const base=s=>{
 let k=key(s.species);
 for(const [prefix,suffix] of [['alolan','alola'],['hisuian','hisui'],['galarian','galar'],['paldean','paldea']]){
  if(k.startsWith(prefix)&&index.has(k.slice(prefix.length)+suffix)){k=k.slice(prefix.length)+suffix;break;}
 }
 return index.get(k).baseSpecies;
};
const stone=s=>data.items.find(i=>i.id===key(s.item))?.megaStone?.[s.species];
const field=weekendField(validateTeam,base), sample=usageOf(field.train);
const dual=importTeam(read('research/offline/weekend-seed.txt'));
const incumbent=importTeam(read('research/offline/weekend-control.txt'));
const dualText=exportTeam(dual);
assert.equal(hash(dualText),'897a6b28df705faac1fb5188ff7edf71bf4dbe7bbab928d0f17f7c92497dcb0b');
assert.equal(hash(read('research/offline/weekend-control.txt')),'85bcba054a597f4527a02fad7b97b57f45a646fda6c3c938c302a93eab007816');
assert.deepEqual(dual.map(s=>s.species),['Froslass','Kingambit','Sneasler','Rillaboom','Primarina','Salamence']);
const variants={},rejected=[];
function register(name,sets,origin,mono=false){
 const validation=validateTeam(sets);
 if(!validation.ok||!sets.every(s=>researchSpread(s.evs))||new Set(sets.map(base)).size!==6){
  rejected.push({name,origin,reason:validation.problems??'spread or species'});return false;
 }
 if(mono){
  assert.equal(sets.filter(stone).length,1);
  assert.equal(sets.find(stone).species,'Salamence');
  assert(!sets.some(s=>s.species==='Froslass'));
  const gate=admission('discovery-competitive',sets,sample.usage,validateTeam,base,m=>dex.getMove(m));
  if(!gate.eligible){rejected.push({name,origin,reason:gate});return false;}
 }
 const paste=exportTeam(sets);
 if(Object.values(variants).some(v=>hash(v.paste)===hash(paste)))return false;
 variants[name]={sets,origin,paste,mono};return true;
}
assert(register('incumbent',incumbent,'certified reference'));
assert(register('dual',dual,'previous frozen challenger'));
const targets=['Heatran','Garchomp','Gholdengo','Incineroar','Farigiraf','Regieleki','Grimmsnarl','Arcanine-Hisui','Basculegion','Glimmora','Whimsicott'];
const pool=field.train.flatMap(f=>f.team.map(s=>({set:s,foe:f.id,event:f.event})));
const others=new Set(dual.slice(1).map(s=>key(s.item)));
const sig=s=>JSON.stringify([s.species,s.item,s.ability,s.nature,[...s.moves].sort(),s.evs,s.gender]);
for(const species of targets){
 const eligible=pool.filter(x=>x.set.species===species&&!stone(x.set)&&!others.has(key(x.set.item)));
 const grouped=new Map();
 for(const x of eligible){
  const k=sig(x.set),v=grouped.get(k)??{...x,count:0};v.count++;grouped.set(k,v);
 }
 // Most repeated compatible exact training set, first source as deterministic tie break.
 const order=[...grouped.values()].sort((a,b)=>b.count-a.count||a.foe-b.foe||sig(a.set).localeCompare(sig(b.set)));
 for(const x of order){
  const sets=structuredClone(dual); sets[0]=structuredClone(x.set);
  if(register(key(species),sets,{foe:x.foe,event:x.event,count:x.count,replacement:species},true))break;
 }
}
const initial=Object.keys(variants).filter(n=>variants[n].mono);
assert(initial.length>=5,'too few eligible mono-Mega arms');
save('admission',{fieldDigest:WEEKEND_DIGEST,training:field.train.map(f=>f.id),eligible:variants,rejected});
print('ADMISSION',{arms:initial,rejected:rejected.length});
const seeds=new Map(),nativeOwners=new Set(),summaries={},total={games:0,attempts:0};
function seedAt(phase,i){
 const k=phase+'|'+i;
 if(!seeds.has(k)){
  for(let retry=0;retry<128;retry++){
   const seed='salamence-discovery-v1|'+k+(retry?'|retry-'+retry:'');
   const token=seedFrom(seed).join();
   if(nativeOwners.has(token))continue;
   seeds.set(k,{seed,token});nativeOwners.add(token);break;
  }
  assert(seeds.has(k),'native seed exhausted');
 }
 return seeds.get(k);
}
function modPreview(agent,replace){
 const old=agent.player.preview.bind(agent.player);
 agent.player.preview=info=>{
  const value=old(info);assert.match(value,/^team [1-6]{4}$/);
  const four=replace(value.slice(5).split('').map(Number));
  assert.equal(four.length,4);assert.equal(new Set(four).size,4);
  return 'team '+four.join('');
 };
}
function play(name,foe,seed,flip,style){
 const team=variants[name].sets;
 const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
 let desired=null;
 if(style==='enemy-reserve')modPreview(them,([a,b,c,d])=>[c,d,a,b]);
 if(style==='own-reserve')modPreview(us,([a,b,c,d])=>[c,d,a,b]);
 if(style==='force-froslass'||style==='force-salamence'){
  assert.equal(name,'dual');
  const lead=style==='force-froslass'?1:6,ban=lead===1?6:1;
  modPreview(us,four=>{desired=[...new Set([lead,...four,1,2,3,4,5,6])].filter(i=>i!==ban).slice(0,4);return desired;});
 }
 const agents=flip?[them,us]:[us,them],side=flip?'p2':'p1',other=flip?'p1':'p2';
 const trace=tracePlayers(agents.map(a=>a.player));
 const r=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed,keepLog:true,maxTurns:180,players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(r,trace.decisions);
 if(!evidence.valid)print('NATIVE_FAILURE',{name,seed,side,style,foe:foe.id,evidence,tail:r.log.slice(-35)});
 assert(evidence.valid&&r.seed===seed);
 if(desired)assert.deepEqual(r[side].brought,desired.map(i=>i-1));
 const events=r.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 const megas=events.filter(l=>l.startsWith('|-mega|'+side)).map(l=>l.split('|').at(-2));
 assert(megas.length<=1);
 total.games++;total.attempts+=evidence.attempts;
 return {name,foe:foe.id,event:foe.event,seed,side,style,win:r.winner===side,own:r[side].brought,opp:r[other].brought,megas,evidence,events};
}
function stage(label,names,opponents,rounds=1,style='natural',phase=label){
 const rows=[],stats={},events={};
 const games=2*opponents.length*rounds;
 for(let i=0;i<games;i++){
  const f=opponents[Math.floor(i/2)%opponents.length],{seed}=seedAt(phase,i);
  for(const name of names)rows.push(play(name,f,seed,i%2===1,style));
 }
 for(const name of names){
  const own=rows.filter(r=>r.name===name),sets=variants[name].sets;
  const tally={games:own.length,wins:0,brought:{},megas:{},leads:{},events:{}};
  for(const r of own){
   tally.wins+=Number(r.win);
   for(const i of r.own){const k=sets[i].species;tally.brought[k]=(tally.brought[k]??0)+1;}
   for(const mega of r.megas)tally.megas[mega]=(tally.megas[mega]??0)+1;
   const lead=r.own.slice(0,2).map(i=>sets[i].species).sort().join('+');tally.leads[lead]=(tally.leads[lead]??0)+1;
   const ev=tally.events[r.event]??={games:0,wins:0};ev.games++;ev.wins+=Number(r.win);
  }
  stats[name]=tally;
 }
 save(label,{scope:'archived diagnostic benchmark',style,stats,rows});
 summaries[label]=stats;print(label,stats);
 return names.slice().sort((a,b)=>stats[b].wins-stats[a].wins);
}
const screen=stage('screen',['incumbent','dual',...initial],field.train);
const parents=screen.filter(n=>variants[n].mono).slice(0,3);
for(const parent of parents){
 const sets=structuredClone(variants[parent].sets);sets[5].nature='Modest';
 register(parent+'_modest',sets,{parent,mutation:'Timid to Modest'},true);
}
const finalists=[...parents,...parents.map(p=>p+'_modest').filter(n=>variants[n])];
const ranking=stage('selection',['incumbent','dual',...finalists],field.select,3);
const selected=ranking.find(n=>variants[n].mono);
assert(selected);
const candidate=variants[selected],control=read('research/offline/weekend-control.txt');
const frozen={policy:'heuristic',format:FORMAT,controlHash:hash(control),candidateHash:hash(candidate.paste),selected,challenger:selected,final:ranking,scope:'archived exploratory only; no certification'};
save('freeze',frozen);
fs.writeFileSync(out+'control.txt',control,{flag:'wx'});
fs.writeFileSync(out+'challenger.txt',candidate.paste,{flag:'wx'});
print('FROZEN',{...frozen,paste:candidate.paste,origin:candidate.origin});
const compare=['incumbent','dual',selected];
stage('benchmark',compare,field.test,1,'natural','benchmark');
stage('enemy-reserve',compare,field.test,1,'enemy-reserve','benchmark');
stage('own-reserve',compare,field.test,1,'own-reserve','benchmark');
stage('force-froslass',['dual'],field.test,1,'force-froslass','benchmark');
stage('force-salamence',['dual'],field.test,1,'force-salamence','benchmark');
const dump=(id,sets)=>({id,sets:sets.map(s=>({...s,moves:s.moves.map(m=>dex.getMove(m).name)}))});
save('validation-teams',compare.map(n=>dump(n,variants[n].sets)));
save('validation-opponents',field.test.map(f=>dump(f.id,f.team)));
execFileSync('python',['-m','research.shared.coverage_audit','--dex','data/md/dex.json','--teams',out+'validation-teams.json','--field',out+'validation-opponents.json','--output',out+'validation-coverage.json'],{stdio:'inherit'});
save('seeds',Object.fromEntries(seeds));
save('report',{scope:'previously exposed December archives only; no promotion or certificate',selected,frozen,variants,summaries,total,independent:false,liveAuthorization:false,certificate:'NOT REQUESTED'});
print('FINISH',{selected,total,certificate:'NOT REQUESTED',independent:false,liveAuthorization:false});
