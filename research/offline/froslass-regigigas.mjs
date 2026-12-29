// Supplemental synthetic stress diagnostic. Informs stress limits only, never selection,
// tournament coverage, field independence, or a standalone qualification decision.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,normalizeSet,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {hash32} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {hash} from './core.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const mode=process.argv[2]??'froslass';assert(['froslass','commander'].includes(mode)||mode==='discovery'&&process.env.POKEPROTOCOL_WEEKEND_CHALLENGER==='1');
const out='reports/offline/'+mode+'/';
const registered=json(out+'freeze.json');
if(mode==='froslass')assert.deepEqual(registered,json('research/offline/froslass-freeze-20261224.json').frozen);
const control=read(out+'control.txt'),candidate=read(out+'challenger.txt');
assert.equal(hash(control),registered.controlHash);
assert.equal(hash(candidate),registered.candidateHash);
const cert=json('reports/md/migration-certification.json');
assert(cert.passed&&cert.format===registered.format);
const dex=loadDex();
const original=json('data/md/synthetic-seeds.json').teams.find(t=>t.id==='toxic');
assert(original);
const foe=structuredClone(original.sets);
function set(species,item,ability,nature,evs,moves){
 return normalizeSet({species,item,ability,nature,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0,...evs},moves,level:50});
}
// Exactly reconstruct the earlier Commander structural search's synthetic Doodle fixture.
foe[0]=set('Regigigas','Silk Scarf','Slow Start','Adamant',{hp:32,atk:32,spd:2},['Double-Edge','Drain Punch','High Horsepower','Protect']);
foe[1]=set('Whimsicott','Mental Herb','Prankster','Timid',{hp:32,spa:2,spe:32},['Tailwind','Moonblast','Taunt','Encore']);
foe[2]=set('Grafaiai','Focus Sash','Prankster','Jolly',{hp:32,atk:2,spe:32},['Doodle','Knock Off','Taunt','Protect']);
const teams={control:importTeam(control),candidate:importTeam(candidate)};
for(const t of [foe,...Object.values(teams)]){
 const v=validateTeam(t);
 assert(v.ok,JSON.stringify(v.problems));
}
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const rows=[],tokens=new Set();
for(const style of ['natural','forced-doodle-opening'])for(let i=0;i<48;i++){
 const seed=[mode+'-regigigas-stress-v1',style,i].join('|'),token=seedFrom(seed).join(),flip=i%2===1;
 assert(!tokens.has(token));tokens.add(token);
 for(const [arm,team] of Object.entries(teams)){
  const own=makePlayer({type:'heuristic'},dex,hash32(seed+'us'));
  const enemy=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
  if(style==='forced-doodle-opening'){
   const preview=enemy.player.preview.bind(enemy.player);
   enemy.player.preview=info=>{
    const p=preview(info);assert.match(p,/^team [1-6]{4}$/);
    return 'team '+[...new Set([1,3,...p.slice(5).split('').map(Number)])].slice(0,4).join('');
   };
  }
  const agents=flip?[enemy,own]:[own,enemy],side=flip?'p2':'p1',other=flip?'p1':'p2';
  const trace=tracePlayers(agents.map(a=>a.player));
  const result=playBattle({p1:flip?foe:team,p2:flip?team:foe,seed,keepLog:true,maxTurns:180,
   players:trace.players,assume:agents.map(a=>a.assume)});
  const evidence=audit(result,trace.decisions);
  assert(evidence.valid&&result.seed===seed,JSON.stringify({arm,seed,evidence}));
  const opposing=result[other].brought,selected=result[side].brought;
  if(style==='forced-doodle-opening')assert.deepEqual(opposing.slice(0,2),[0,2]);
  const events=result.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|-ability|-endability|win)\|/.test(l));
  const hasDoodle=events.some(l=>l.startsWith('|move|'+other)&&l.includes('|Doodle|'));
  const activated=events.some(l=>l.startsWith('|-mega|'+side)&&l.includes('|Froslass|'));
  rows.push({style,arm,seed,token,side,win:result.winner===side,selected,opposing,
   hasDoodle,activated,evidence,events,
   ...(mode==='commander'?{commanderActivated:events.some(l=>l.startsWith('|-activate|'+side)&&l.includes('Commander'))}:{})});
 }
}
const byStyle={};
for(const style of ['natural','forced-doodle-opening']){
 byStyle[style]={};
 for(const arm of Object.keys(teams)){
  const rr=rows.filter(r=>r.style===style&&r.arm===arm);assert.equal(rr.length,48);
  byStyle[style][arm]={games:rr.length,wins:rr.filter(r=>r.win).length,
   regigigasBrought:rr.filter(r=>r.opposing.includes(0)).length,
   regigigasLed:rr.filter(r=>r.opposing.slice(0,2).includes(0)).length,
   doodleUsed:rr.filter(r=>r.hasDoodle).length,froslassMega:rr.filter(r=>r.activated).length,
   ...(mode==='commander'?{commander:rr.filter(r=>r.commanderActivated).length}:{}),
   decisions:rr.reduce((sum,r)=>sum+r.evidence.attempts,0)};
 }
}
assert.equal(rows.length,192);
const report={scope:'synthetic-only supplementary stress; not tournament evidence or standalone certification',
 fixture:'directed/md/commander-structural/search.ts:stress-regigigas-doodle',
 registered,foe,byStyle,rows};
fs.writeFileSync(out+'regigigas-stress.json',JSON.stringify(report)+'\n',{flag:'wx'});
console.log('REGIGIGAS STRESS',JSON.stringify(byStyle));

