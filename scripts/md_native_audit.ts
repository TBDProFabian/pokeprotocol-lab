// Runs in champions-lab/scripts. Native battle smoke is separate from optimizer policy certification.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS,CALC} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,validateTeam,statPointProblems} from '../src/engine/sets.ts';
import {playBattle} from '../src/engine/battle.ts';
import {RandomPlayer} from '../src/engine/policy/random.ts';
import {calculate} from '../src/engine/calc.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {toID} from '../src/engine/dex.ts';
const data=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8'));
const dex=loadDex(), sd=PS.Dex.forFormat(FORMAT_ID);
const seeds=['a','b','c'].map(id=>({id:'genesis-'+id,sets:importTeam(fs.readFileSync('../teams/md-genesis-'+id+'.txt','utf8'))}));
const all=[...seeds,...data.teams];
const dir='../reports/md';fs.mkdirSync(dir,{recursive:true});
const save=(file,x)=>fs.writeFileSync(dir+'/'+file,JSON.stringify(x,null,2)+'\n');
assert.equal(FORMAT_ID,'gen9championsvgc2026regmd');
assert.equal(data.observed,false);
assert.equal(sd.moves.get('rockslide').accuracy,95);
assert.equal(sd.moves.get('rockslide').secondary.chance,20);
for(const id of ['screech','metalsound','steelwing','frostbreath']) assert.equal(sd.moves.get(id).accuracy,100);
for(const t of all){
  const v=validateTeam(t.sets);assert(v.ok,t.id+': '+v.problems.join('; '));
  assert.equal(t.sets.length,6);
  for(const s of t.sets){
    assert(!s.species.toLowerCase().includes('golisopod'));
    assert.equal(Object.values(s.evs).reduce((a,b)=>a+b,0),66);
    assert.deepEqual(statPointProblems(s.evs),[]);
  }
}
const commander=data.teams.find(t=>t.id==='commander');
const opp=seeds[0];
class CommanderSmoke extends RandomPlayer {
  preview(){return 'team 1234';}
}
const b=playBattle({p1:commander.sets,p2:opp.sets,players:[new CommanderSmoke(12),new RandomPlayer(24)],seed:'md-commander-native',keepLog:true});
const logs=b.log||[];
const activation=logs.some(s=>s.includes('Commander')&&s.includes('-activate'));
save('native-smoke.json',{format:FORMAT_ID,engine:PINS.showdown.commit,validatedTeams:all.length,commanderActivation:activation,endedBy:b.endedBy,turns:b.turns,invalid:b.p1.stats.invalid+b.p2.stats.invalid,log:logs});
assert(activation,'Commander not activated in controlled lead smoke');
assert.equal(b.endedBy,'win','native battle failed to finish');
const gen=CALC.Generations.get(0), missing=[];
for(const t of all)for(const s of t.sets){
  const species=dex.getSpecies(s.species);
  // Canonical Aegislash naming handled by lab wrapper, not used in this pool.
  if(!gen.species.get(toID(s.species)))missing.push('species:'+s.species);
  if(!gen.items.get(toID(s.item)))missing.push('item:'+s.item);
  if(!gen.abilities.get(toID(s.ability)))missing.push('ability:'+s.ability);
  for(const m of s.moves)if(!gen.moves.get(toID(m)))missing.push('move:'+m);
  const item=sd.items.get(s.item);
  const mega=item.megaStone?.[s.species];
  if(mega){
    const c=gen.species.get(toID(mega)),p=sd.species.get(mega);
    if(!c)missing.push('mega:'+mega);
    else if(c.abilities?.[0]!==p.abilities['0'])missing.push('mega ability:'+mega);
  }
}
save('calc-coverage.json',{missing:[...new Set(missing)],scope:'names used by 13 seeded teams; not universal calc certification'});
assert.equal(missing.length,0,'missing calculator data '+[...new Set(missing)].join(', '));
// Build a test-only field for upstream roll-comparison oracle. No tournament claims, no historical fallback.
fs.writeFileSync('data/field.json',JSON.stringify({meta:{sources:[],builtAt:new Date().toISOString(),synthetic:true},spreadPrior:{},teams:all.filter(t=>!t.holdout).map(t=>({...t,reg:'M-D'})),usage:{},smogonSets:{}}));
console.log('native smoke and calc coverage passed, roll oracle next');
