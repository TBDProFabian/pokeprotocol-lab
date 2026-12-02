// Tiny coevolution pilot, only enabled after a compatibility gate. No observed field usage.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../src/engine/sets.ts';
import {runBattles} from '../src/engine/runner.ts';
import {rng,hash32} from '../src/engine/stats.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
const root='../reports/md';
const gate=JSON.parse(fs.readFileSync(root+'/policy-gate.json','utf8'));
assert(gate.passed,'refuse ranking without policy gate');
const certification=JSON.parse(fs.readFileSync(root+'/migration-certification.json','utf8'));
assert(certification.passed && certification.format===FORMAT_ID,'refuse ranking without all migration gates');
const data=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8'));
const fixed=data.teams.filter(t=>!t.holdout),holdout=data.teams.filter(t=>t.holdout);
const genesis=['a','b','c'].map(id=>({id:'genesis-'+id,archetype:'candidate',sets:importTeam(fs.readFileSync('../teams/md-genesis-'+id+'.txt','utf8'))}));
const dex=loadDex(),sd=PS.Dex.forFormat(FORMAT_ID);
const seed='md-genesis-v1',r=rng(hash32(seed));
const draw=a=>a[Math.floor(r()*a.length)];
const pick=a=>a[Math.floor(r()*a.length)];
const signature=t=>t.map(s=>JSON.stringify([s.species,s.item,s.ability,s.nature,s.evs,s.moves])).sort().join('|');
const pool=[...fixed,...genesis].flatMap(t=>t.sets);
const seen=new Set([...fixed,...genesis,...holdout].map(t=>signature(t.sets)));
const isMega=s=>!!sd.items.get(s.item).megaStone;
function legal(sets){
  if(sets.length!==6)return false;
  if(new Set(sets.map(s=>sd.species.get(s.species).baseSpecies)).size!==6)return false;
  if(new Set(sets.map(s=>s.item)).size!==6)return false;
  // Multiple distinct Mega Stones may be registered; the battle engine enforces one evolution per battle.
  if(sets.some(s=>s.moves.length!==4||Object.values(s.evs).reduce((a,b)=>a+b,0)!==66||Object.values(s.evs).some(v=>v<0||v>32)))return false;
  return validateTeam(sets).ok;
}
function mutate(parent,other,id){
  for(let i=0;i<200;i++){
    let t=structuredClone(parent.sets);let slot=Math.floor(r()*6),s=t[slot],kind='';
    let roll=r();
    if(roll<.45){t[slot]=structuredClone(draw(pool));kind='registered synthetic set substitution';}
    else if(roll<.65){t[slot]=structuredClone(draw(other.sets));kind='peer crossover';}
    else if(roll<.82){
      const source=draw(pool.filter(x=>!isMega(x)&&x.item!==s.item));
      if(isMega(s)||!source)continue;
      s.item=source.item;kind='item mutation';
    }else{
      const from=draw(Object.keys(s.evs).filter(k=>s.evs[k]>=2));
      const to=draw(Object.keys(s.evs).filter(k=>k!==from&&s.evs[k]<=30));
      if(!from||!to)continue;
      s.evs[from]-=2;s.evs[to]+=2;kind='stat-point mutation';
    }
    if(t.some(s=>sd.items.get(s.item).id==='assaultvest'&&s.moves.some(m=>sd.moves.get(m).category==='Status')))continue;
    if(t.some(s=>['choiceband','choicespecs','choicescarf'].includes(sd.items.get(s.item).id)&&s.moves.some(m=>sd.moves.get(m).category==='Status')))continue;
    const key=signature(t);
    if(!seen.has(key)&&legal(t)){seen.add(key);return {id,archetype:parent.archetype,sets:t,parent:parent.id,other:other.id,mutation:kind};}
  }
  throw Error('unable to generate legal unique child '+id);
}
let battles=0;const records=[];
async function matches(candidates,opponents,n,phase,weighted){
  const jobs=[],pairs=[];
  for(const a of candidates)for(const b of opponents){
    if(!weighted && a.id===b.id)continue;
    const start=jobs.length;
    for(let i=0;i<n;i++){
      const swap=i%2===1;
      jobs.push({id:jobs.length,p1:swap?b.sets:a.sets,p2:swap?a.sets:b.sets,p1Player:{type:'heuristic'},p2Player:{type:'heuristic'},seed:seed+'|'+phase+'|'+b.id+'|'+Math.floor(i/2)});
    }
    pairs.push({a:a.id,b:b.id,archetype:b.archetype,start,n});
  }
  const result=await runBattles(jobs,{workers:2});
  assert.equal(result.length,jobs.length);
  assert(result.every(Boolean),'missing battle result');
  battles+=jobs.length;
  const rows=pairs.map(p=>{
    let w=0,l=0,t=0,invalid=0,mega=0;
    for(let i=0;i<p.n;i++){
      const x=result[p.start+i],side=i%2?'p2':'p1';
      if(x.winner===side)w++;else if(x.winner)l++;else t++;
      invalid+=x.p1.stats.invalid+x.p2.stats.invalid;
      if(x[side].stats.megaTurn!==null)mega++;
    }
    return {...p,w,l,t,invalid,mega,rate:(w+.5*t)/p.n};
  });
  const ranking=candidates.map(a=>{
    const rs=rows.filter(x=>x.a===a.id),total=rs.reduce((s,x)=>s+(weighted?data.weights[x.archetype]:1),0);
    const score=rs.reduce((s,x)=>s+x.rate*(weighted?data.weights[x.archetype]:1),0)/total;
    return {id:a.id,score,rows:rs,invalid:rs.reduce((s,x)=>s+x.invalid,0)};
  }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  records.push({phase,ranking});fs.writeFileSync(root+'/pilot-progress.json',JSON.stringify({battles,records},null,2));
  return ranking;
}
// All seven fixed archetypes retained every generation; mirror matches keep the training field identical.
let population=[...genesis,...fixed];
assert(population.every(t=>legal(t.sets)));
let elites=[];
for(let gen=0;gen<2;gen++){
  const fixedRank=await matches(population,fixed,8,'g'+gen+'-fixed',true);
  // Peer matches omit self; every fixed-field evaluation includes all seven benchmark archetypes.
  const peers=await matches(population,population,4,'g'+gen+'-peers',false);
  const scores=fixedRank.map(x=>({id:x.id,score:.75*x.score+.25*peers.find(y=>y.id===x.id).score})).sort((a,b)=>b.score-a.score);
  elites=scores.slice(0,3).map(x=>population.find(t=>t.id===x.id));
  fs.writeFileSync(root+'/generation-'+gen+'.json',JSON.stringify({scores,population,elites:elites.map(t=>t.id)},null,2));
  if(gen===0)population=[...elites,...Array.from({length:6},(_,i)=>mutate(elites[i%3],elites[(i+1)%3],'g1-child-'+i))];
}
// Freeze chosen candidate after a fresh, common training-field promotion round, then holdout only.
const finalists=[...elites,...genesis.filter(g=>!elites.some(e=>e.id===g.id))];
const promotion=await matches(finalists,fixed,24,'promotion',true);
const winner=finalists.find(t=>t.id===promotion[0].id);
fs.writeFileSync(root+'/selected.json',JSON.stringify(winner,null,2));
fs.writeFileSync(root+'/selected.txt',exportTeam(winner.sets));
const test=await matches([winner],holdout,40,'holdout',false);
fs.writeFileSync(root+'/pilot-summary.json',JSON.stringify({scope:'synthetic experimental pilot, not real-world win rate',format:FORMAT_ID,pins:PINS,battles,selected:winner.id,holdout:test,selection:promotion,records,limitations:['small sample','limited engineering pilot: synthetic seed sets only; not full-roster search','heuristic policy; Commander behavior requires separate certification','holdouts not tournament data']},null,2));
