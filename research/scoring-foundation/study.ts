// Frozen scoring experiment. Diagnostic only. Never modifies Arena or production.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PS} from '../src/engine/vendor.ts';
import {loadDex} from '../src/engine/load.ts';
import {FORMAT_ID,PINS} from '../src/engine/pins.ts';
import {importTeam,normalizeSet,validateTeam} from '../src/engine/sets.ts';
import {ruleSpread} from '../src/engine/priors.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32,rng} from '../src/engine/stats.ts';
import {tracePlayers,audit} from './native-evidence.mjs';
import {analyzeTrialPreview} from '../src/engine/policy/preview.ts';
import {encodePreview} from '../src/engine/policy/actions.ts';
import {verifyCells,allBrings,slotKey} from './coverage_gate.mjs';
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const src='../research/scoring-foundation',out='../reports/scoring-foundation';
fs.mkdirSync(out,{recursive:true});
const save=(n,x)=>fs.writeFileSync(out+'/'+n+'.json',JSON.stringify(x,null,2)+'\n');
const hash=s=>createHash('sha256').update(s).digest('hex');
const cert=JSON.parse(fs.readFileSync('../reports/md/migration-certification.json','utf8'));
assert(cert.passed&&cert.format===FORMAT_ID,'Fresh M-D migration certification required');
const bytes=fs.readFileSync('../observations/md/2026-12-21-weekend-tournaments.json');
const snapshot=JSON.parse(bytes.toString());
assert.equal(snapshot.regulation,'M-D');
const dex=loadDex(),sd=PS.Dex.forFormat(FORMAT_ID);
const reject=[],dupes=[],field=[],seen=new Set();
const events=snapshot.events.filter(e=>e.standardCandidate===true)
  .sort((a,b)=>b.players-a.players||String(a.sourceId).localeCompare(String(b.sourceId)));
for(const e of events)for(const row of [...e.topCutSheets].sort((a,b)=>a.placing-b.placing)){
 const id=String(e.sourceId)+':'+row.row;
 try{
  assert(Number.isInteger(row.placing)&&row.placing>=1&&row.placing<=Math.ceil(e.players/2),'outside top half');
  assert(row.sets.length===6,'incomplete sheet');
  const sets=row.sets.map(([species,item,ability,nature,moves])=>{
   const sp=sd.species.get(species),ab=sd.abilities.get(ability),na=sd.natures.get(nature),it=sd.items.get(item??'');
   assert(sp.exists&&ab.exists&&na.exists&&(it.exists||item==='')&&moves.length===4&&moves.every(m=>sd.moves.get(m).exists),'unrecognized public set');
   const set=normalizeSet({species:sp.name,item:it.exists?it.name:'',ability:ab.name,nature:na.name,level:50,moves:moves.map(m=>sd.moves.get(m).name)});
   set.evs=ruleSpread(dex,set.species,set,dex.data.natures.find(n=>n.id===na.id));
   assert(Object.values(set.evs).reduce((x,y)=>x+y,0)===66&&Object.values(set.evs).every(x=>Number.isInteger(x)&&x>=0&&x<=32),'invalid inferred points');
   return set;
  });
  const v=validateTeam(sets);assert(v.ok,JSON.stringify(v.problems));
  const composition=sets.map(s=>sd.species.get(s.species).baseSpecies).sort().join('|');
  if(seen.has(composition)){dupes.push({id,composition});continue;}
  seen.add(composition);
  field.push({id,event:e.name,placing:row.placing,players:e.players,composition,sets,
   headline:e.players===252&&row.placing===1&&e.name.includes('Victory Road')});
 }catch(err){reject.push({id,event:e.name,placing:row.placing,reason:String(err.message)})}
}

const protocol=JSON.parse(fs.readFileSync(src+'/protocol.json','utf8'));
assert.equal(protocol.schema,'pokeprotocol.scoring-foundation.v1');
assert.equal(hash(bytes),protocol.fieldSha256,'frozen source mismatch');
const rosters=Object.entries(protocol.teams).map(([id,paste])=>{
 const sets=importTeam(paste as string);
 assert.equal(sets.length,6,id);
 assert(sets.every(s=>Object.values(s.evs).reduce((a,b)=>a+b,0)===66),id+': point budget');
 const v=validateTeam(sets);assert(v.ok,id+': '+JSON.stringify(v.problems));
 const pair=sets.map((s,i)=>({s,i})).filter(({s})=>s.species==='Dondozo'||s.ability==='Commander').map(({i})=>i);
 assert(pair.length===0||pair.length===2,id+': expected full Commander pair or neither');
 return {id,sets,pair,independent:pair.length?sets.map((_,i)=>i).filter(i=>!pair.includes(i)):null};
});
const headline=field.find(x=>x.headline);assert(headline,'no headline roster');
const ordered=field.filter(x=>!x.headline).sort((a,b)=>hash('scoring-foundation-v1|'+a.composition).localeCompare(hash('scoring-foundation-v1|'+b.composition)));
const fitting=ordered.slice(0,protocol.fitCount),validation=[headline,...ordered.slice(protocol.fitCount,protocol.fitCount+protocol.validationCount-1)];
assert.equal(fitting.length,protocol.fitCount);
assert.equal(validation.length,protocol.validationCount);
assert.equal(new Set([...fitting,...validation].map(x=>x.composition)).size,fitting.length+validation.length,'overlapping field');
const sentinels=fitting.slice(0,protocol.sentinelCount);
const profiles=Object.keys(protocol.profiles);
assert.equal(profiles[0],'baseline');
save('frozen-panel',{sourceSha256:hash(bytes),protocolSha256:hash(fs.readFileSync(src+'/protocol.json')),format:FORMAT_ID,pins:PINS,
 fitting,validation,sentinelIds:sentinels.map(x=>x.id),rosters,reject,dupes,
 limitation:'Composition-disjoint internal split of a previously consulted public field; inferred stat points; not independent human validation or promotion.'});
const jobs=[],rows=[];
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
function planned(phase,opponents,profileIds,mode='free'){
 const batch=[];
 for(const team of rosters)for(const foe of opponents)for(const side of ['p1','p2'])for(const profile of profileIds){
  const forces=mode==='all'?allBrings():mode==='independent'?(team.independent?[team.independent]:[]):[null];
  for(const force of forces){
   const seed='scoring-foundation-v1|'+team.id+'|'+foe.id+'|'+side;
   const id=[phase,team.id,foe.id,side,profile,force?force.join(''):'free'].join('|');
   batch.push({id,phase,team:team.id,foe:foe.id,side,profile,seed,force,
     noCommander:force!=null&&team.pair.length===2&&!team.pair.every(i=>force.includes(i))});
  }
 }
 return batch;
}
function runBatch(batch){
 jobs.push(...batch);save('planned-cells',jobs); // freeze before execution
 const finished=[];
 for(const job of batch){
  const team=rosters.find(x=>x.id===job.team),foe=field.find(x=>x.id===job.foe);
  const flip=job.side==='p2',usSeed=hash32(job.seed+'us');
  const us=makePlayer({type:'heuristic'},dex,usSeed),them=makePlayer({type:'heuristic'},dex,hash32(job.seed+'them'));
  const original=us.player.preview.bind(us.player);
  let submitted,baseline,tracePreview;
  us.player.preview=info=>{
   const defaultCommand=original(info);baseline=defaultCommand.slice(5).split('').map(n=>Number(n)-1);
   const publicInfo={...info,oppTeam:info.oppTeam.map(s=>({...s,evs:zero}))};
   const u=rng(usSeed)();
   // Independent reconstruction of the exact default call. Never expose actual opponent SP.
   const control=analyzeTrialPreview(dex,publicInfo,u,{});
   assert.equal(encodePreview(control.chosen),defaultCommand,'baseline replay mismatch');
   const analysis=job.profile==='baseline'&&!job.force?control:analyzeTrialPreview(dex,publicInfo,u,protocol.profiles[job.profile],job.force??undefined);
   submitted=analysis.chosen;
   tracePreview={baseline,chosen:submitted,chosenMega:analysis.chosenMega,strategy:analysis.myStrategy,
    leadScores:analysis.leadScores,baselineStrategy:control.myStrategy};
   return encodePreview(submitted);
  };
  const [a,b]=flip?[them,us]:[us,them],trace=tracePlayers([a.player,b.player]);
  let row={...job};
  try{
   const result=playBattle({seed:job.seed,p1:flip?foe.sets:team.sets,p2:flip?team.sets:foe.sets,
    players:trace.players,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});
   const own=result[job.side],proof=audit(result,trace.decisions);
   const activationLines=Array.isArray(result.log)?result.log.filter(l=>l.includes('|-activate|')&&l.includes('Commander')&&l.split('|')[2]?.startsWith(job.side)):null;
   Object.assign(row,{audit:proof,submitted,brought:own.brought,leads:own.leads,preview:tracePreview,
    win:proof.valid?result.winner===job.side:null,commander:activationLines===null?null:activationLines.length>0,activationLines,
    megaTurn:own.stats.megaTurn,turns:result.turns,termination:result.endedBy});
  }catch(err){Object.assign(row,{audit:{valid:false},win:null,commander:null,error:String(err.stack??err)})}
  rows.push(row);finished.push(row);fs.appendFileSync(out+'/games.jsonl',JSON.stringify(row)+'\n');
  if(rows.length%64===0)console.log('progress',rows.length,'phase',job.phase);
 }
 const gate=verifyCells(batch,finished);
 console.log('verified phase',batch[0]?.phase,JSON.stringify(gate));
 return finished;
}
function metrics(rs){
 const win=rs.filter(r=>r.win).length;
 const commander=rs.filter(r=>r.commander).length;
 const brought=rs.filter(r=>rosters.find(t=>t.id===r.team).pair.length===2&&rosters.find(t=>t.id===r.team).pair.every(i=>r.brought.includes(i))).length;
 const pairLeads=rs.filter(r=>rosters.find(t=>t.id===r.team).pair.length===2&&rosters.find(t=>t.id===r.team).pair.every(i=>r.leads.includes(i))).length;
 return {games:rs.length,wins:win,rate:rs.length?win/rs.length:null,commander,commanderPairBrought:brought,commanderPairLed:pairLeads};
}
function compare(rs,profile){
 const base=rs.filter(r=>r.profile==='baseline'),challenger=rs.filter(r=>r.profile===profile);
 const bySeed=new Map(base.map(r=>[r.seed,r]));assert.equal(bySeed.size,base.length);
 assert.equal(base.length,challenger.length);
 const pairs=challenger.map(r=>{let b=bySeed.get(r.seed);assert(b);return {team:r.team,delta:Number(r.win)-Number(b.win)};});
 const gains=pairs.filter(r=>r.delta===1).length,losses=pairs.filter(r=>r.delta===-1).length;
 const perRoster=Object.fromEntries(rosters.map(t=>{let p=pairs.filter(r=>r.team===t.id);return [t.id,p.reduce((s,r)=>s+r.delta,0)/p.length];}));
 return {profile,...metrics(challenger),gain:(gains-losses)/pairs.length,gains,losses,perRoster};
}
const fit=runBatch(planned('fit',fitting,profiles));
assert(fit.some(r=>r.profile==='baseline'&&r.commander),'no real Commander activation recorded; telemetry gap');
const selection=profiles.map(p=>compare(fit,p));
const eligible=selection.filter(r=>r.profile!=='baseline'&&r.gain>=protocol.selection.minimumFitGain&&Object.values(r.perRoster).every(v=>v>=-protocol.selection.maximumRosterFitRegression))
 .sort((a,b)=>b.gain-a.gain||profiles.indexOf(a.profile)-profiles.indexOf(b.profile));
const selected=eligible[0]?.profile??'baseline';
save('fitting-selection',{selected,selection,criteria:protocol.selection});
console.log('FIT_SELECTION '+JSON.stringify({selected,selection}));
const val=runBatch(planned('validation',validation,[...new Set(['baseline',selected])]));
const validationResult=compare(val,selected);
save('validation',{selected,comparison:validationResult,baseline:metrics(val.filter(r=>r.profile==='baseline')),
 headline: Object.fromEntries([...new Set(['baseline',selected])].map(p=>[p,metrics(val.filter(r=>r.foe===headline.id&&r.profile===p))]))});
const independent=runBatch(planned('independent', [...fitting,...validation], ['baseline'],'independent'));
const full=runBatch(planned('all-brings',sentinels,['baseline'],'all'));
const verified=verifyCells(jobs,rows);
const alt=rosters.filter(t=>t.independent).map(t=>{
 let forced=independent.filter(r=>r.team===t.id),natural=[...fit,...val].filter(r=>r.profile==='baseline'&&r.team===t.id),bySeed=new Map(natural.map(r=>[r.seed,r]));
 assert.equal(natural.length,forced.length);
 const pairs=forced.map(r=>{const n=bySeed.get(r.seed);assert(n);return Number(r.win)-Number(n.win)});
 return {team:t.id,independent:metrics(forced),natural:metrics(natural),gains:pairs.filter(x=>x===1).length,losses:pairs.filter(x=>x===-1).length};
});
const coverage=rosters.map(t=>{
 const rs=full.filter(r=>r.team===t.id);let combinations=Object.fromEntries(allBrings().map(b=>[slotKey(b),metrics(rs.filter(r=>slotKey(r.brought)===slotKey(b)))]));
 assert(Object.values(combinations).every(c=>c.games===sentinels.length*2));
 return {team:t.id,combinations};
});
const summary={scope:'internal diagnostic only; no policy promotion; no Arena or training changes',selected,verified,
 fieldCount:field.length,fitCount:fitting.length,validationCount:validation.length,sentinelCount:sentinels.length,
 fit:selection,validation:validationResult,validationBaseline:metrics(val.filter(r=>r.profile==='baseline')),
 alt,coverage,limitations:['Already consulted public roster source; inferred SP; no independent real-human validation','Only preview weights profiled; move policy, pruning, opponent behavior, setup/positioning remain separate research stages','Forced brings use matchup-aware lead ranking conditional on four; all six lead pairs not individually simulated','Each cell uses one paired seed per side; small internal validation, not competitive certification']};
save('summary',summary);
console.log('FINAL_SCORING_SUMMARY '+JSON.stringify({...summary,coverage:coverage.map(x=>({team:x.team,combinations:Object.keys(x.combinations).length}))}));
