// Archived actual top-half open sheets, for supplemental threat diagnostics only.
// Source Stat Points absent; use the existing documented importer prior. Never include in selection or independent field.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,normalizeSet,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {ruleSpread} from '../../champions-lab/src/engine/priors.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {hash32} from '../../champions-lab/src/engine/stats.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {publicSpeciesName} from '../md/persistent-evolution/tournament-source.mjs';
import {researchSpread} from '../md/persistent-evolution/core.mjs';
import {hash} from './core.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const mode=process.argv[2]??'froslass';assert(['froslass','commander'].includes(mode)||mode==='discovery'&&process.env.POKEPROTOCOL_WEEKEND_CHALLENGER==='1');
const out='reports/offline/'+mode+'/';
const registered=json(out+'freeze.json');
if(mode==='froslass')assert.deepEqual(registered,json('research/offline/froslass-freeze-20261224.json').frozen);
const control=read(out+'control.txt'),candidate=read(out+'challenger.txt');
assert.equal(hash(control),registered.controlHash);assert.equal(hash(candidate),registered.candidateHash);
const cert=json('reports/md/migration-certification.json');assert(cert.passed&&cert.format===registered.format);
const archive=json('research/offline/regigigas-archive.json');
assert.equal(archive.archiveSha256,'ca6ff0c864715a8780378bfd0dd4d45a09c9f1790efc0a3c2725e694bdf5558a');
const dex=loadDex(),sd=PS.Dex.forFormat(registered.format);
const teams={control:importTeam(control),candidate:importTeam(candidate)};
for(const team of Object.values(teams))assert(validateTeam(team).ok);
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const cases=[],tokens=new Set();
for(const fixture of archive.fixtures){
 const test={fixture,spread:'inferred',sets:null,rejection:null,rows:[],summary:{}};
 cases.push(test);
 let opponent;
 try{
  assert(fixture.placing<=fixture.topHalfCutoff&&fixture.decklist.length===6);
  opponent=fixture.decklist.map(m=>{
   const species=sd.species.get(publicSpeciesName(m)),nature=sd.natures.get(m.nature),
    ability=sd.abilities.get(m.ability),item=sd.items.get(m.item),moves=m.attacks.map(x=>sd.moves.get(x));
   assert(species.exists&&nature.exists&&ability.exists&&item.exists&&moves.every(x=>x.exists),'unrecognized public set');
   const set=normalizeSet({species:species.name,nature:nature.name,ability:ability.name,item:item.name,
     gender:m.gender??'',moves:moves.map(x=>x.name),evs:m.statPoints});
   set.evs=ruleSpread(dex,set.species,set,dex.data.natures.find(n=>n.id===nature.id));
   assert(researchSpread(set.evs));return set;
  });
  test.sets=opponent;
  const validation=validateTeam(opponent);assert(validation.ok,validation.problems.join('; '));
 }catch(e){test.rejection=String(e.message);console.log('ARCHIVED REGIGIGAS QUARANTINE',fixture.eventId,test.rejection);continue;}
 const opening=['Starmie','Regigigas'].map(species=>opponent.findIndex(x=>x.species===species));
 assert(opening.every(i=>i>=0));
 for(const style of ['natural','forced-skill-swap-opening'])for(let i=0;i<24;i++){
  const seed=[mode==='froslass'?'archived-regigigas-v1':mode+'-archived-regigigas-v1',fixture.eventId,style,i].join('|'),token=seedFrom(seed).join(),flip=i%2===1;
  assert(!tokens.has(token));tokens.add(token);
  for(const [arm,team] of Object.entries(teams)){
   const own=makePlayer({type:'heuristic'},dex,hash32(seed+'us')),
      enemy=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
   if(style==='forced-skill-swap-opening'){
    const preview=enemy.player.preview.bind(enemy.player);
    enemy.player.preview=info=>{
     const p=preview(info);assert.match(p,/^team [1-6]{4}$/);
     return 'team '+[...new Set([...opening.map(x=>x+1),...p.slice(5).split('').map(Number)])].slice(0,4).join('');
    };
   }
   const agents=flip?[enemy,own]:[own,enemy],side=flip?'p2':'p1',other=flip?'p1':'p2';
   const trace=tracePlayers(agents.map(a=>a.player));
   const result=playBattle({p1:flip?opponent:team,p2:flip?team:opponent,seed,keepLog:true,maxTurns:180,
    players:trace.players,assume:agents.map(a=>a.assume)});
   const evidence=audit(result,trace.decisions);
   assert(evidence.valid&&result.seed===seed,JSON.stringify({arm,seed,evidence}));
   const opposing=result[other].brought,selected=result[side].brought;
   if(style==='forced-skill-swap-opening')assert.deepEqual(opposing.slice(0,2),opening);
   const events=result.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|-ability|-endability|win)\|/.test(l));
   test.rows.push({style,arm,seed,token,side,win:result.winner===side,selected,opposing,evidence,events,
    regigigasBrought:opposing.includes(opening[1]),
    skillSwapUsed:events.some(l=>l.startsWith('|move|'+other)&&l.includes('|Skill Swap|')),
    froslassMega:events.some(l=>l.startsWith('|-mega|'+side)&&l.includes('|Froslass|')),
    ...(mode==='commander'?{commanderActivated:events.some(l=>l.startsWith('|-activate|'+side)&&l.includes('Commander'))}:{})});
  }
 }
 assert.equal(test.rows.length,96);
 for(const style of ['natural','forced-skill-swap-opening']){
  test.summary[style]={};
  for(const arm of Object.keys(teams)){
   const rr=test.rows.filter(r=>r.style===style&&r.arm===arm);assert.equal(rr.length,24);
   test.summary[style][arm]={games:rr.length,wins:rr.filter(r=>r.win).length,
    regigigasBrought:rr.filter(r=>r.regigigasBrought).length,skillSwapUsed:rr.filter(r=>r.skillSwapUsed).length,
    froslassMega:rr.filter(r=>r.froslassMega).length,
    ...(mode==='commander'?{commander:rr.filter(r=>r.commanderActivated).length}:{}),decisions:rr.reduce((sum,r)=>sum+r.evidence.attempts,0)};
  }
 }
 console.log('ARCHIVED REGIGIGAS',fixture.eventId,JSON.stringify(test.summary));
}
fs.writeFileSync(out+'regigigas-archived.json',JSON.stringify({scope:archive.scope,archiveSha:archive.archiveSha256,
 registered,cases})+'\n',{flag:'wx'});

