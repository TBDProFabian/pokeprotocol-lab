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
import {verifyCells,slotKey} from './coverage_gate.mjs';
import {withTurnValueWeights} from '../src/engine/policy/heuristic.ts';
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const src='../research/ice-flex-v2',out='../reports/ice-flex-v2';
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
assert.equal(protocol.schema,'pokeprotocol.scoring-foundation.flex-v2');
assert.equal(hash(bytes),protocol.sourceSha256);
const teams=Object.entries(protocol.teams).map(([id,value]:[string,any])=>{
 const sets=importTeam(value.paste);return {id,ice:value.ice,flex:value.flex,sets,independent:[2,3,4,5]};
});
const kaede={id:'kaede',ice:null,flex:null,sets:importTeam(protocol.kaede),independent:null};
const rosters=[...teams,kaede];
assert.equal(teams.length,22,'frozen candidate count mismatch');
for(const team of rosters){
 assert.equal(team.sets.length,6);assert(team.sets.every(s=>Object.values(s.evs).reduce((a,b)=>a+b,0)===66));
 const v=validateTeam(team.sets);assert(v.ok,team.id+': '+JSON.stringify(v.problems));
 if(team.ice){
  for(const i of [0,1,2,4])assert.deepEqual(team.sets[i],teams[0].sets[i],'shared core drift: '+team.id);
  assert.deepEqual(team.sets[3],teams.find(t=>t.ice===team.ice).sets[3],'snow setter drift');
  assert(team.sets[1].ability==='Commander');
 }
}
const headline=field.find(x=>x.headline);assert(headline);
const oldOrder=field.filter(x=>!x.headline).sort((a,b)=>hash('scoring-foundation-v1|'+a.composition).localeCompare(hash('scoring-foundation-v1|'+b.composition)));
const previouslyUsed=new Set([headline.composition,...oldOrder.slice(0,23).map(x=>x.composition)]);
const eligible=field.filter(x=>!previouslyUsed.has(x.composition)).sort((a,b)=>hash('ice-flex-v2|'+a.composition).localeCompare(hash('ice-flex-v2|'+b.composition)));
const fitting=eligible.slice(0,protocol.fitCount),validation=eligible.slice(protocol.fitCount,protocol.fitCount+protocol.validationCount);
assert.equal(fitting.length,protocol.fitCount);assert.equal(validation.length,protocol.validationCount);
assert.equal(new Set([...fitting,...validation].map(x=>x.composition)).size,fitting.length+validation.length);
assert([...fitting,...validation].every(x=>!previouslyUsed.has(x.composition)));
const leadSentinels=fitting.slice(0,protocol.leadSentinelCount),turnFit=fitting.slice(0,protocol.turnFitCount),turnVal=validation.slice(0,protocol.turnValidationCount);
save('frozen-panel',{sourceSha256:hash(bytes),protocolSha256:hash(fs.readFileSync(src+'/protocol.json')),pins:PINS,format:FORMAT_ID,
 teams:rosters,fitting,validation,headline,excludedPhase1:[...previouslyUsed],leadSentinels:leadSentinels.map(x=>x.id),turnFit:turnFit.map(x=>x.id),turnVal:turnVal.map(x=>x.id),reject,dupes});
const profiles=Object.keys(protocol.profiles);
const jobs=[],rows=[];
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
function plan(phase,rs,opponents,profileIds=['baseline'],reps=1){
 const out=[];
 for(const t of rs)for(const foe of opponents)for(const mode of t.independent?['natural','independent']:['natural'])for(let rep=0;rep<reps;rep++)for(const side of ['p1','p2'])for(const profile of profileIds){
  const seed='ice-flex-v2|'+foe.id+'|'+side+'|'+rep;
  const id=[phase,t.id,foe.id,mode,side,rep,profile].join('|');
  out.push({id,phase,team:t.id,foe:foe.id,side,rep,profile,mode,seed,force:mode==='independent'?t.independent:null,noCommander:mode==='independent'||!t.ice});
 }
 return out;
}
function run(batch){
 jobs.push(...batch);save('planned-cells',jobs);
 const complete=[];
 for(const job of batch){
  const team=rosters.find(x=>x.id===job.team),foe=field.find(x=>x.id===job.foe),flip=job.side==='p2';
  const usSeed=hash32(job.seed+'us'),spec=protocol.profiles[job.profile];
  assert(spec);
  const us=makePlayer({type:'heuristic',position:spec.position,pruneTo:spec.pruneTo},dex,usSeed),them=makePlayer({type:'heuristic'},dex,hash32(job.seed+'them'));
  const original=us.player.preview.bind(us.player),choose=us.player.choose.bind(us.player);
  if(spec.hp!==undefined)us.player.choose=(view,ctx)=>withTurnValueWeights(spec.hp,spec.ko,()=>choose(view,ctx));
  let submitted,preview;
  us.player.preview=info=>{
   const defaultCommand=original(info);
   const publicInfo={...info,oppTeam:info.oppTeam.map(s=>({...s,evs:zero}))};
   const u=rng(usSeed)(),control=analyzeTrialPreview(dex,publicInfo,u,{});
   assert.equal(encodePreview(control.chosen),defaultCommand,'default replay mismatch');
   const analysis=job.force?analyzeTrialPreview(dex,publicInfo,u,{},job.force):control;
   submitted=job.lead?[...job.lead,...job.referenceOrder.filter(i=>!job.lead.includes(i))]:analysis.chosen;
   if(job.lead){assert.equal(slotKey(submitted),slotKey(job.force));assert.equal(slotKey(submitted.slice(0,2)),slotKey(job.lead));}
   preview={baseline:control.chosen,chosen:submitted,strategy:analysis.myStrategy,leadScores:analysis.leadScores,chosenMega:analysis.chosenMega};
   return encodePreview(submitted);
  };
  const [a,b]=flip?[them,us]:[us,them],trace=tracePlayers([a.player,b.player]);
  let row={...job};
  try{
   const result=playBattle({seed:job.seed,p1:flip?foe.sets:team.sets,p2:flip?team.sets:foe.sets,players:trace.players,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});
   const own=result[job.side],proof=audit(result,trace.decisions);
   let turn=0,veilEvents=[];
   if(Array.isArray(result.log))for(const line of result.log){
    const fields=line.split('|');
    if(fields[1]==='turn')turn=Number(fields[2]);
    if(['-sidestart','-sideend'].includes(fields[1])&&fields[2]?.startsWith(job.side)&&fields[3]?.includes('Aurora Veil'))
      veilEvents.push({turn,kind:fields[1],line});
   }
   const activationLines=Array.isArray(result.log)?result.log.filter(l=>l.includes('|-activate|')&&l.includes('Commander')&&l.split('|')[2]?.startsWith(job.side)):null;
   Object.assign(row,{audit:proof,submitted,brought:own.brought,leads:own.leads,preview,win:proof.valid?result.winner===job.side:null,
    commander:activationLines===null?null:activationLines.length>0,activationLines,veilEvents,veil:veilEvents.some(v=>v.kind==='-sidestart'),firstVeilTurn:veilEvents.find(v=>v.kind==='-sidestart')?.turn??null,megaTurn:own.stats.megaTurn,turns:result.turns,
    termination:result.endedBy});
   if(job.lead)assert.equal(slotKey(own.leads),slotKey(job.lead));
  }catch(err){Object.assign(row,{audit:{valid:false},win:null,commander:null,error:String(err.stack??err)})}
  complete.push(row);rows.push(row);fs.appendFileSync(out+'/games.jsonl',JSON.stringify(row)+'\n');
  if(rows.length%64===0)console.log('progress',rows.length,'phase',job.phase);
 }
 const gate=verifyCells(batch,complete);console.log('verified phase',batch[0]?.phase,JSON.stringify(gate));
 return complete;
}
const key=r=>[r.team,r.foe,r.mode,r.side,r.rep].join('|');
const metric=rs=>({games:rs.length,wins:rs.filter(r=>r.win).length,rate:rs.length?rs.filter(r=>r.win).length/rs.length:null,
 commander:rs.filter(r=>r.commander).length,mega:rs.filter(r=>r.megaTurn!=null).length,veil:rs.filter(r=>r.veil).length,turnOneVeil:rs.filter(r=>r.firstVeilTurn===1).length});
function teamsummary(rs,ts){
 return ts.map(t=>{
  let natural=metric(rs.filter(r=>r.team===t.id&&r.mode==='natural')),independent=metric(rs.filter(r=>r.team===t.id&&r.mode==='independent'));
  return {id:t.id,ice:t.ice,flex:t.flex,natural,independent,
    mean:independent.games?(natural.rate+independent.rate)/2:natural.rate,worst:independent.games?Math.min(natural.rate,independent.rate):natural.rate};
 }).sort((a,b)=>b.mean-a.mean||b.worst-a.worst||rosters.findIndex(t=>t.id===a.id)-rosters.findIndex(t=>t.id===b.id));
}
const fit=run(plan('flex-fit',rosters,fitting));
assert(fit.some(r=>r.commander),'no direct activation evidence');
const ranked=teamsummary(fit,teams);
const finalists=['froslass','ninetales'].flatMap(ice=>ranked.filter(t=>t.ice===ice).slice(0,protocol.finalistsPerIce).map(t=>teams.find(x=>x.id===t.id)));
const actionTeams=['froslass','ninetales'].flatMap(ice=>ranked.filter(t=>t.ice===ice).slice(0,protocol.actionFinalistsPerIce).map(t=>teams.find(x=>x.id===t.id))).concat([kaede]);
save('fit-ranking',{ranked,finalists:finalists.map(t=>t.id),actionTeams:actionTeams.map(t=>t.id)});
console.log('FLEX_FIT '+JSON.stringify({ranked,finalists:finalists.map(t=>t.id)}));
const baselineFit=new Map(fit.map(r=>[key(r),r]));
// Exhaust every lead pair for the EXACT same previously selected four on both modes.
// Reference order and seeds are frozen before the lead tests.
const leadJobs=plan('lead-exhaustion',[...finalists,kaede],leadSentinels).flatMap(j=>{
 const reference=baselineFit.get(key(j));assert(reference);
 const four=reference.submitted;
 const sorted=[...four].sort((a,b)=>a-b),pairs=[];
 for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)pairs.push([sorted[a],sorted[b]]);
 return pairs.map(pair=>({...j,id:j.id+'|'+pair.join(''),force:four,lead:pair,referenceOrder:four,
   noCommander:!four.includes(0)||!four.includes(1)||j.team==='kaede'}));
});
const leads=run(leadJobs);
const leadReport={groups:0,baselineWins:0,anyAlternativeWonWhenBaselineLost:0,oracleWins:0,exactBaselineReplays:0};
for(const j of plan('lead-exhaustion',[...finalists,kaede],leadSentinels)){
 const baseline=baselineFit.get(key(j));const rs=leads.filter(r=>key(r)===key(j));assert.equal(rs.length,6);
 const exact=rs.find(r=>slotKey(r.lead)===slotKey(baseline.leads));assert(exact);
 assert.deepEqual(exact.submitted,baseline.submitted,'baseline lead/order replay drift');
 assert.equal(exact.win,baseline.win,'baseline result replay drift');
 leadReport.groups++;leadReport.baselineWins+=Number(baseline.win);leadReport.oracleWins+=Number(rs.some(r=>r.win));
 leadReport.anyAlternativeWonWhenBaselineLost+=Number(!baseline.win&&rs.some(r=>r.win));leadReport.exactBaselineReplays++;
}
save('lead-coverage',{...leadReport,limitation:'Oracle best of six is an optimistic upper bound, not a selectable policy; do not promote'});
console.log('LEAD_COVERAGE '+JSON.stringify(leadReport));
function compare(rs,profile){
 const base=rs.filter(r=>r.profile==='baseline'),trial=rs.filter(r=>r.profile===profile);assert.equal(base.length,trial.length);
 const map=new Map(base.map(r=>[key(r),r]));assert.equal(map.size,base.length);
 const paired=trial.map(r=>{const b=map.get(key(r));assert(b);assert.deepEqual(r.submitted,b.submitted,'action-scoring change altered preview');return {team:r.team,mode:r.mode,delta:Number(r.win)-Number(b.win)}});
 const groups=[...new Set(paired.map(r=>r.team+'|'+r.mode))];
 const modeDelta=Object.fromEntries(groups.map(g=>{let p=paired.filter(r=>r.team+'|'+r.mode===g);return [g,p.reduce((s,r)=>s+r.delta,0)/p.length]}));
 const gains=paired.filter(r=>r.delta===1).length,losses=paired.filter(r=>r.delta===-1).length;
 return {profile,...metric(trial),gain:(gains-losses)/paired.length,gains,losses,modeDelta};
}
const actionFit=run(plan('action-fit',actionTeams,turnFit,profiles));
for(const r of actionFit.filter(r=>r.profile==='baseline')){const b=baselineFit.get(key(r));assert(b);assert.equal(r.win,b.win);assert.deepEqual(r.submitted,b.submitted)}
const actionRanking=profiles.map(p=>compare(actionFit,p));
const chosenAction=actionRanking.filter(r=>r.profile!=='baseline'&&r.gain>=protocol.selection.minimumFitGain&&Object.values(r.modeDelta).every(x=>x>=-protocol.selection.maximumModeFitRegression))
 .sort((a,b)=>b.gain-a.gain||profiles.indexOf(a.profile)-profiles.indexOf(b.profile))[0]?.profile??'baseline';
save('action-fit',{ranking:actionRanking,chosenAction});
console.log('ACTION_FIT '+JSON.stringify({chosenAction,ranking:actionRanking}));
const valid=run(plan('flex-validation',[...finalists,kaede],validation));
const actionVal=run(plan('action-validation',actionTeams,turnVal,[...new Set(['baseline',chosenAction])]));
const baselineValid=new Map(valid.map(r=>[key(r),r]));
for(const r of actionVal.filter(r=>r.profile==='baseline')){const b=baselineValid.get(key(r));assert(b);assert.equal(r.win,b.win);assert.deepEqual(r.submitted,b.submitted)}
const headlineRows=run(plan('headline',finalists,[headline],['baseline'],protocol.headlineReplicates));
const verified=verifyCells(jobs,rows);
const summary={scope:'internal diagnostic only; no policy promotion',verified,fitCount:fitting.length,validationCount:validation.length,candidateCount:teams.length,
 fit:ranked,validation:teamsummary(valid,finalists),headline:teamsummary(headlineRows,finalists),leadReport,actionRanking,chosenAction,
 actionValidation:compare(actionVal,chosenAction),baselineActionValidation:metric(actionVal.filter(r=>r.profile==='baseline')),
 limits:['Previously consulted frozen field, internal disjoint composition split, inferred opponent points','Fixed candidate sets not optimized per flex; some are manually chosen','Forced independent modes and fixed lead pairs measure counterfactuals, not automatic policy deployment','One seed per side on fitting/validation, repeated headline seeds only; no unseen human validation','Turn score trial weights affect direct damage/KO terms including own opponent model; not all support values or opponent priors']};
save('summary',summary);console.log('ICE_FLEX_SUMMARY '+JSON.stringify(summary));
