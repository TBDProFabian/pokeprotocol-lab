// Diagnostic only: isolate lead selection with unchanged roster and brought four.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
import {unitOf,analyzePreview} from '../src/engine/policy/preview.ts';
import {encodePreview} from '../src/engine/policy/actions.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32,rng} from '../src/engine/stats.ts';

import {tracePlayers,audit} from './native-evidence.mjs';

process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex(),out='../reports/arena/kaede-lead-ablation';
fs.mkdirSync(out,{recursive:true});
const roster=importTeam(fs.readFileSync('../arena/chimera-control.txt','utf8'));
assert.equal(roster.length,6); assert(validateTeam(roster).ok);
const events=JSON.parse(fs.readFileSync('../research/dec17/field.json','utf8'));
const field=[];
for(const event of events)for(const [i,rows] of event.teams.entries()){
 if(i===0)continue; // same development panel as PR80; exclude five winners
 const id=event.url.split('/').pop()+'-'+(i+1);
 const team=importTeam(rows.map(([mon,item,ability,nature,moves])=>
  mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n'));
 for(const mon of team)mon.evs=unitOf(dex,mon,true).set.evs;
 assert(team.length===6&&validateTeam(team).ok,id);
 field.push({id,team});
}
assert.equal(field.length,32);
assert.equal(new Set(field.map(f=>f.id)).size,32);
const sorted=(xs:number[])=>[...xs].sort((a,b)=>a-b);
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
const records=[];
for(const foe of field)for(const flip of [false,true]){
 const seed='kaede-lead-ablation-v1|'+foe.id+'|'+Number(flip);
 const usSeed=hash32(seed+'us'),themSeed=hash32(seed+'them');
 let reference,referencePairs;
 for(let variant=0;variant<6;variant++){
  const us=makePlayer({type:'heuristic'},dex,usSeed);
  const them=makePlayer({type:'heuristic'},dex,themSeed);
  const basePreview=us.player.preview.bind(us.player);
  let baseline,submitted,scores;
  us.player.preview=info=>{
   const original=basePreview(info);
   assert.match(original,/^team [1-6]{4}$/);
   baseline=original.slice(5).split('').map(n=>Number(n)-1);
   assert.equal(new Set(baseline).size,4);
   const pair=sorted(baseline.slice(0,2));
   const others=[];
   for(let a=0;a<4;a++)for(let b=a+1;b<4;b++){
    const p=sorted([baseline[a],baseline[b]]);
    if(p.join()!==pair.join())others.push(p);
   }
   others.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
   const pairs=[pair,...others];
   if(variant===0){
    reference=baseline; referencePairs=pairs;
    const publicInfo={...info,oppTeam:info.oppTeam.map(s=>({...s,evs:zero}))};
    const u=rng(usSeed)();
    const analysis=analyzePreview(dex,publicInfo,u);
    assert.equal(encodePreview(analysis.chosen),original,'score trace must match actual baseline');
    scores=analysis.leadScores.map(x=>({pair:x.pair,score:x.score}));
    assert(scores.every(x=>Number.isFinite(x.score)));
   }else{
    assert.deepEqual(baseline,reference,'baseline drift in paired cell');
    assert.deepEqual(pairs,referencePairs);
   }
   submitted=variant===0?baseline:[...pairs[variant],...baseline.filter(n=>!pairs[variant].includes(n))];
   assert.deepEqual(sorted(submitted),sorted(baseline));
   return 'team '+submitted.map(n=>n+1).join('');
  };
  const [a,b]=flip?[them,us]:[us,them],side=flip?'p2':'p1';
  const trace=tracePlayers([a.player,b.player]);
  const result=playBattle({seed,p1:flip?foe.team:roster,p2:flip?roster:foe.team,
   players:trace.players,assume:[a.assume,b.assume],maxTurns:180});
  assert(submitted&&baseline);
  const own=result[side];
  assert.deepEqual(sorted(own.brought),sorted(submitted),'native brought mismatch');
  assert.deepEqual(sorted(own.leads),sorted(submitted.slice(0,2)),'native lead mismatch');
  const invalid=result.p1.stats.invalid+result.p2.stats.invalid;
  const lead=own.leads.map(i=>roster[i].species).sort();
  const row={audit:audit(result,trace.decisions),foe:foe.id,seed,side,variant,baseline,submitted,scores,lead,brought:own.brought,
   rillaboom:lead.includes('Rillaboom'),win:result.winner===side,
   winner:result.winner??null,terminal:result.endedBy,invalid,turns:result.turns};
  records.push(row);
  fs.writeFileSync(out+'/games.json',JSON.stringify(records));
  assert.equal(invalid,0,'invalid native action');
  assert(result.winner&&result.endedBy!=='turncap','nondecisive native result');
 }
}
assert.equal(records.length,384);
const totals=Object.fromEntries(['attempts','rejected','recovered','defaults','fallbacks'].map(k=>
 [k,records.reduce((sum,r)=>sum+r.audit[k],0)]));
const evidence={...totals,games:records.length,failed:records.filter(r=>!r.audit.valid).length};
console.log(JSON.stringify(evidence));
assert.equal(evidence.failed,0,'missing, incomplete or invalid native evidence');
const bases=records.filter(r=>r.variant===0);
const alternatives=records.filter(r=>r.variant!==0);
const group=rows=>({games:rows.length,wins:rows.filter(r=>r.win).length,
 gains:rows.filter(r=>r.win&&!bases.find(b=>b.seed===r.seed).win).length,
 losses:rows.filter(r=>!r.win&&bases.find(b=>b.seed===r.seed).win).length});
const summary={evidence,scope:'development diagnostic only; forced choices are not an adaptive policy',
 baseline:group(bases),baselineRillaboom:bases.filter(r=>r.rillaboom).length,
 alternativeWithRillaboom:group(alternatives.filter(r=>r.rillaboom)),
 alternativeWithoutRillaboom:group(alternatives.filter(r=>!r.rillaboom)),
 cells:bases.map(b=>({seed:b.seed,foe:b.foe,lead:b.lead,win:b.win,scores:b.scores,
  alternatives:alternatives.filter(a=>a.seed===b.seed).map(a=>({lead:a.lead,win:a.win}))})),
 limitations:['Previously used tournament sheets, inferred spreads; no independent holdout',
 'Alternatives are unordered lead pairs; alternative lead slot order is deterministic, not separately tested',
 'Do not pick a winner from hindsight or treat alternatives as independent games',
 'No Zermelo-specific claim without verified logs; no promotion or live behavior change']};
fs.writeFileSync(out+'/summary.json',JSON.stringify(summary,null,2));
console.log(JSON.stringify({...summary,cells:undefined}));
