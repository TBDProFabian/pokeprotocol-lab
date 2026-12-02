// Neutral roster inventory and first broad synthetic screen; no historical team priors.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS,CALC} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {toID} from '../src/engine/dex.ts';
import {normalizeSet,validateSet,validateTeam,exportTeam} from '../src/engine/sets.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {runBattles} from '../src/engine/runner.ts';
const out='../reports/md',dex=loadDex(),sd=PS.Dex.forFormat(FORMAT_ID);
const cert=JSON.parse(fs.readFileSync(out+'/migration-certification.json','utf8'));
assert(cert.passed&&cert.format===FORMAT_ID);
const policy=JSON.parse(fs.readFileSync('../data/md/search-policy.json','utf8'));
assert.equal(policy.excludedSpecies.length,0);assert.equal(policy.forcedSpecies.length,0);assert.equal(policy.forcedMega,null);
const modes=JSON.parse(fs.readFileSync('../data/md/search-modes.json','utf8'));
const mode=process.argv[2]||'discovery';assert(['discovery','directed'].includes(mode));
const constraint=mode==='directed'?modes.directed.queue[0].requiredSpecies:[];
const r=rng(hash32('md-roster-neutral-v1'));
const draw=a=>a[Math.floor(r()*a.length)];
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function save(name,x){fs.writeFileSync(out+'/'+mode+'-'+name+'.json',JSON.stringify(x,null,2)+'\n');}
const base=dex.data.species.filter(s=>!s.isMega&&!s.battleOnly);
const routes=dex.data.items.flatMap(i=>Object.entries(i.megaStone||{}).map(([name,target])=>({species:dex.getSpecies(name),target:dex.getSpecies(target),item:i.name})));
const ordinary=dex.data.items.filter(i=>!i.megaStone);
const registeredNames=new Set(base.map(s=>s.id));
for(const x of routes){assert(x.species&&x.target&&registeredNames.has(x.species.id),'unresolved Mega route');assert.equal(dex.megaForStone(x.item,x.species.name)?.id,x.target.id);}
const support=['protect','fakeout','tailwind','trickroom','followme','ragepowder','haze','clearsmog','wideguard','helpinghand','taunt','encore','spore','willowisp','thunderwave','recover','roost','partingshot','psychup','doodle','calmmind','swordsdance','nastyplot'];
function build(sp,ability,stone,target,attempt){
  const bs=(target||sp).baseStats;
  const physical=bs.atk>=bs.spa;
  const role=attempt%3; // both offensive and bulky profiles, no usage or species preference
  const evs={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
  const attack=physical?'atk':'spa',defense=bs.def<=bs.spd?'def':'spd';
  let nature;
  if(role===0){evs[attack]=32;evs.spe=32;evs.hp=2;nature=physical?'Jolly':'Timid';}
  else if(role===1){evs.hp=32;evs[attack]=32;evs[defense]=2;nature=physical?'Adamant':'Modest';}
  else{evs.hp=32;evs[defense]=24;evs[attack]=10;nature=defense==='def'?'Bold':'Calm';if(physical)nature=defense==='def'?'Impish':'Careful';}
  const moves=sp.learnset.map(m=>dex.getMove(m)).filter(Boolean);
  const attackScore=m=>((m.category==='Physical'?bs.atk:bs.spa)/Math.max(bs.atk,bs.spa,1))*(m.basePower||55)*(m.accuracy===true?1:m.accuracy/100)*((target||sp).types.includes(m.type)?1.5:1)*(m.flags.includes('charge')?.55:1)*(m.flags.includes('recharge')?.6:1)*(m.spread?1.10:1)+Math.max(0,m.priority)*12+r()*25;
  const scored=moves.filter(m=>m.category!=='Status').map(m=>({m,v:attackScore(m)})).sort((a,b)=>b.v-a.v).map(x=>x.m);
  const selected=[],usedTypes=new Set();
  const push=m=>{if(m&&!selected.includes(m.name)&&selected.length<4){selected.push(m.name);return true;}return false;};
  let item=stone||'';
  if(!stone){
    const common=role===0?['Focus Sash','Life Orb','Choice Scarf','Expert Belt','Choice Band','Choice Specs']:role===1?['Sitrus Berry','Assault Vest','Leftovers','Life Orb','Weakness Policy']:['Sitrus Berry','Leftovers','Mental Herb','Rocky Helmet','Lum Berry'];
    item=attempt<3?draw(common.filter(x=>dex.getItem(x))):attempt<14?draw(ordinary).name:'';
  }
  const restrictive=['assaultvest','choiceband','choicespecs','choicescarf'].includes(toID(item));
  if(!restrictive && (role===2 || !scored.length)){
    for(const id of shuffle(support))if(push(moves.find(m=>m.id===id))&&selected.length>=2)break;
  }
  for(const m of scored){if(usedTypes.has(m.type))continue;if(push(m))usedTypes.add(m.type);if(selected.length>= (restrictive?4:role===2?3:3))break;}
  if(!restrictive)push(moves.find(m=>m.id==='protect'));
  for(const m of scored)push(m);
  if(!restrictive)for(const m of shuffle(moves))push(m);
  if(!selected.length)return null;
  return normalizeSet({species:sp.name,ability,item,moves:selected,nature,evs,gender:sp.gender==='M'||sp.gender==='F'?sp.gender:''});
}
const pool=[],coverage=[],missing=[];
for(const row of [...base.map(species=>({species,item:'',target:null})),...routes]){
  const sp=row.species,id=sp.id+'|'+(row.target?.id||'base');
  const entries=[];
  for(const ability of [...new Set(Object.values(sp.abilities))]){
    let legal=null,last=[];
    for(let attempt=0;attempt<24;attempt++){
      const set=build(sp,ability,row.item,row.target,attempt);
      if(!set)continue;
      const v=validateSet(set);last=v.problems;
      if(v.ok){legal=set;break;}
    }
    if(legal){entries.push({id,ability,set:legal,target:row.target?.name||null});pool.push(entries.at(-1));}
    else missing.push({id,species:sp.name,ability,reason:last});
  }
  coverage.push({id,species:sp.name,target:row.target?.name||null,legalAbilities:entries.map(e=>e.ability)});
}
save('inventory',{scope:'validator-legal generated sets, one per registered form/Mega route and ability; not exhaustive sets or items',registeredForms:base.length,megaRoutes:routes.length,battleOnlyForms:dex.data.species.filter(s=>s.battleOnly&&!s.isMega).map(s=>s.name),eligibleItems:dex.data.items.map(x=>x.name),sets:pool,coverage,missing});
console.log(JSON.stringify({mode,registeredForms:base.length,megaRoutes:routes.length,generatedSets:pool.length,coveredRoutes:coverage.filter(x=>x.legalAbilities.length).length,missing}));
assert.equal(missing.length,0,'inventory incomplete; do not rank a truncated roster');
const gen=CALC.Generations.get(0),calcMissing=[],aliases=new Map();
// Match the engine's existing name resolution, but only permit stat/type-equivalent aliases.
function checkSpecies(name){
  if(gen.species.get(toID(name)))return;
  const alias=toID(name)==='aegislash'?'Aegislash-Shield':name.split('-')[0];
  const actual=dex.getSpecies(name),mapped=gen.species.get(toID(alias));
  if(!actual||!mapped||!actual.types.every(t=>mapped.types.includes(t))||actual.types.length!==mapped.types.length||!Object.entries(actual.baseStats).every(([k,v])=>mapped.baseStats[k]===v)){calcMissing.push('species:'+name);return;}
  aliases.set(name,alias);
}
for(const x of pool){
  const s=x.set;
  checkSpecies(s.species);
  if(x.target)checkSpecies(x.target);
  if(s.item&&!gen.items.get(toID(s.item)))calcMissing.push('item:'+s.item);
  if(!gen.abilities.get(toID(s.ability)))calcMissing.push('ability:'+s.ability);
  for(const m of s.moves)if(!gen.moves.get(toID(m)))calcMissing.push('move:'+m);
}
save('calculator-coverage',{missing:[...new Set(calcMissing)],verifiedStatTypeAliases:Object.fromEntries(aliases)});
assert(!calcMissing.length,'unmodeled calculator inputs: '+[...new Set(calcMissing)].join(', '));
const byId=new Map(coverage.map(x=>[x.id,pool.filter(p=>p.id===x.id)]));
const allGroups=[...byId.values()];
const bench=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8'));
const opponents=bench.teams.filter(t=>!t.holdout);
const anchorGroups=mode==='discovery'?allGroups:allGroups.filter(g=>constraint.includes(g[0].set.species));
function createTeam(anchor){
  for(let attempt=0;attempt<160;attempt++){
    const t=[structuredClone(anchor.set)];
    const ids=new Set([sd.species.get(anchor.set.species).baseSpecies]),items=new Set([anchor.set.item].filter(Boolean));
    const add=x=>{
      const b=sd.species.get(x.set.species).baseSpecies;
      if(ids.has(b)||(x.set.item&&items.has(x.set.item)))return false;
      t.push(structuredClone(x.set));ids.add(b);if(x.set.item)items.add(x.set.item);return true;
    };
    for(const name of constraint)if(!t.some(s=>s.species===name)){
      const opts=shuffle(pool.filter(x=>x.set.species===name&&(!modes.directed.queue[0].requiredAbilities?.[name]||x.set.ability===modes.directed.queue[0].requiredAbilities[name])));
      for(const x of opts)if(add(x))break;
    }
    // Equal group sampling; extra ability variants do not increase a form's partner probability.
    for(const g of shuffle(allGroups)){
      if(t.length===6)break;
      for(const x of shuffle(g))if(add(x))break;
    }
    if(t.length===6&&constraint.every(n=>t.some(s=>s.species===n&&(!modes.directed.queue[0].requiredAbilities?.[n]||s.ability===modes.directed.queue[0].requiredAbilities[n])))&&validateTeam(t).ok)return t;
  }
  return null;
}
const candidates=[],failed=[];
for(const g of anchorGroups){
  const eligible=mode==='directed'?g.filter(x=>!modes.directed.queue[0].requiredAbilities?.[x.set.species]||x.set.ability===modes.directed.queue[0].requiredAbilities[x.set.species]):g;
  if(!eligible.length)continue;
  let chosen=null;
  for(const anchor of shuffle(eligible)){
    const sets=createTeam(anchor);
    if(sets){chosen={id:anchor.id,anchor:anchor.set,sets};break;}
  }
  if(chosen)candidates.push(chosen);else failed.push(g[0].id);
}
save('candidate-teams',{candidates,failed,scope:'one randomized legal team per registered form or Mega route; not a controlled species strength ranking'});
assert(!failed.length,'team construction coverage incomplete');
assert(candidates.length>0);
const jobs=[];
for(const a of candidates)for(const b of opponents)for(let seat=0;seat<2;seat++){
  jobs.push({id:jobs.length,p1:seat?b.sets:a.sets,p2:seat?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:'md-screen-v1|'+b.id});
}
const results=await runBattles(jobs,{workers:2,onProgress:(done,total)=>{if(done===total||done%512===0)console.log('screen '+done+'/'+total);}});
assert(results.every(Boolean));
const rankings=[];
let pos=0,invalid=0,caps=0;
for(const a of candidates){
  let score=0;const rows=[];
  for(const b of opponents){
    let wins=0,ties=0;
    for(let seat=0;seat<2;seat++){
      const x=results[pos++];invalid+=x.p1.stats.invalid+x.p2.stats.invalid;caps+=Number(x.endedBy==='turncap');
      wins+=Number(x.winner===(seat?'p2':'p1'));ties+=Number(!x.winner);
    }
    const rate=(wins+.5*ties)/2;score+=bench.weights[b.archetype]*rate;rows.push({opponent:b.id,wins,ties,rate});
  }
  rankings.push({id:a.id,anchor:a.anchor,score,rows});
}
rankings.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
save('screen',{scope:'exploratory screening only: one random partner context per anchor, two games per benchmark, no independent holdout used',format:FORMAT_ID,pins:PINS,games:jobs.length,invalid,turncaps:caps,rankings});
console.log(JSON.stringify({mode,games:jobs.length,invalid,turncaps:caps,anchors:candidates.length,top:rankings.slice(0,10)}));
assert(invalid===0&&caps===0,'screen policy errors; report retained, no promotion');
for(const row of rankings.slice(0,10))fs.writeFileSync(out+'/'+mode+'-screen-'+row.id.replace(/[^a-z0-9]/gi,'-')+'.txt',exportTeam(candidates.find(t=>t.id===row.id).sets));
