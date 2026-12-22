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
import {withVeilProfile} from '../src/engine/policy/heuristic.ts';
import {parseBattleLog} from './parse-log.mjs';
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const src='../research/overnight-veil-electric',out='../reports/overnight-veil-electric';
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
assert.equal(protocol.schema,'pokeprotocol.overnight-electric-veil.v1');
assert.equal(hash(bytes),protocol.sourceSha256);
const teams=Object.entries(protocol.teams).map(([id,t]:[string,any])=>({id,ice:t.ice,flex:t.flex,sets:importTeam(t.paste),independent:[2,3,4,5]}));
assert.equal(teams.length,31);
const kaede={id:'kaede',ice:null,flex:null,sets:importTeam(protocol.kaede),independent:null},rosters=[...teams,kaede];
for(const t of rosters){
 assert.equal(t.sets.length,6,t.id);assert(t.sets.every(s=>Object.values(s.evs).reduce((a,b)=>a+b,0)===66),t.id);
 const v=validateTeam(t.sets);assert(v.ok,t.id+': '+JSON.stringify(v.problems));
 if(t.ice)for(const i of [0,1,2,4])assert.deepEqual(t.sets[i],teams[0].sets[i],'core drift '+t.id);
}
const headline=field.find(x=>x.headline);assert(headline);
const old1=field.filter(x=>!x.headline).sort((a,b)=>hash('scoring-foundation-v1|'+a.composition).localeCompare(hash('scoring-foundation-v1|'+b.composition)));
const used1=new Set([headline.composition,...old1.slice(0,23).map(x=>x.composition)]);
const old2=field.filter(x=>!used1.has(x.composition)).sort((a,b)=>hash('ice-flex-v2|'+a.composition).localeCompare(hash('ice-flex-v2|'+b.composition)));
const used=new Set([...used1,...old2.slice(0,32).map(x=>x.composition)]);
const eligible=field.filter(x=>!used.has(x.composition)).sort((a,b)=>hash('overnight-veil-v1|'+a.composition).localeCompare(hash('overnight-veil-v1|'+b.composition)));
const electric=x=>x.sets.some(s=>['Raichu','Regieleki'].includes(sd.species.get(s.species).baseSpecies));
const es=eligible.filter(electric),gs=eligible.filter(x=>!electric(x));
const en=Math.min(protocol.electricPerSplit,Math.floor(es.length/2)),gn=Math.min(protocol.generalPerSplit,Math.floor(gs.length/2));
assert(en>=protocol.minElectricPerSplit&&gn>=protocol.minGeneralPerSplit,'not enough unused disjoint strata');
const fitting=[...es.slice(0,en),...gs.slice(0,gn)],validation=[...es.slice(en,2*en),...gs.slice(gn,2*gn)];
assert.equal(new Set([...fitting,...validation].map(x=>x.composition)).size,fitting.length+validation.length);
assert([...fitting,...validation].every(x=>!used.has(x.composition)));
const stratifiedSubset=xs=>[...xs.filter(electric).slice(0,protocol.leadSentinelsPerStratum),...xs.filter(x=>!electric(x)).slice(0,protocol.leadSentinelsPerStratum)];
const references=protocol.referenceIds.map(id=>{const t=teams.find(x=>x.id===id);assert(t,id);return t;}).concat([kaede]);
save('frozen-panel',{sourceSha256:hash(bytes),protocolSha256:hash(fs.readFileSync(src+'/protocol.json')),format:FORMAT_ID,pins:PINS,teams:rosters,fitting,validation,headline,excluded:[...used],electricPerSplit:en,generalPerSplit:gn,reject,dupes});
const jobs=[],rows=[];
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
function plan(phase,rs,foes,veilProfiles=['baseline'],leadProfiles=['baseline'],reps=1){
 const out=[];
 for(const t of rs)for(const foe of foes)for(const mode of t.independent?['natural','independent']:['natural'])for(let rep=0;rep<reps;rep++)for(const side of ['p1','p2'])for(const veilProfile of veilProfiles)for(const leadProfile of leadProfiles){
  const seed='overnight-veil-v1|'+foe.id+'|'+side+'|'+rep;
  const profile=veilProfile+'+'+leadProfile;
  const id=[phase,t.id,foe.id,mode,side,rep,profile].join('|');
  out.push({id,phase,team:t.id,foe:foe.id,side,rep,mode,seed,profile,veilProfile,leadProfile,stratum:electric(foe)?'electric':'general',force:mode==='independent'?t.independent:null,noCommander:mode==='independent'||!t.ice});
 }
 return out;
}
function leadChoice(analysis,info,profile){
 if(profile==='baseline')return analysis.chosen;
 const namedElectric=info.oppTeam.some(s=>['Raichu','Regieleki'].includes(sd.species.get(s.species).baseSpecies));
 const rank=analysis.leadScores.map(x=>{
  let score=x.score;
  const leads=x.pair.map(i=>info.myTeam[i]);
  if(profile==='veil_lead'||profile==='combined'){
   if(leads.some(s=>s.moves.includes('Aurora Veil')&&(['Froslass','Ninetales-Alola'].includes(s.species))))score+=0.25;
  }
  if(namedElectric&&(profile==='electric_lead'||profile==='combined')){
   for(const s of leads){
    const types=dex.getSpecies(s.species).types;
    if(types.includes('Ground')||s.ability==='Lightning Rod')score+=0.18;
    if(dex.effectiveness('Electric',types)>1)score-=0.15;
   }
  }
  return {...x,trialScore:score};
 }).sort((a,b)=>b.trialScore-a.trialScore);
 const pair=rank[0].pair;return [...pair,...analysis.chosen.filter(i=>!pair.includes(i))];
}
function run(batch){
 jobs.push(...batch);save('planned-cells',jobs);
 const subset=[];
 for(const job of batch){
  const t=rosters.find(x=>x.id===job.team),foe=field.find(x=>x.id===job.foe),flip=job.side==='p2',usSeed=hash32(job.seed+'us');
  const us=makePlayer({type:'heuristic'},dex,usSeed),them=makePlayer({type:'heuristic'},dex,hash32(job.seed+'them'));
  const orig=us.player.preview.bind(us.player),choose=us.player.choose.bind(us.player);
  if(job.veilProfile!=='baseline')us.player.choose=(view,ctx)=>withVeilProfile(job.veilProfile,()=>choose(view,ctx));
  let submitted,preview;
  us.player.preview=info=>{
   const raw=orig(info),publicInfo={...info,oppTeam:info.oppTeam.map(s=>({...s,evs:zero}))},u=rng(usSeed)();
   const baseline=analyzeTrialPreview(dex,publicInfo,u,{});
   assert.equal(encodePreview(baseline.chosen),raw,'baseline preview mismatch');
   const analysis=job.force?analyzeTrialPreview(dex,publicInfo,u,{},job.force):baseline;
   submitted=leadChoice(analysis,publicInfo,job.leadProfile);
   assert.equal(slotKey(submitted),slotKey(analysis.chosen),'lead trial changed chosen four');
   preview={baseline:baseline.chosen,conditional:analysis.chosen,chosen:submitted,leadScores:analysis.leadScores};
   return encodePreview(submitted);
  };
  const [a,b]=flip?[them,us]:[us,them],trace=tracePlayers([a.player,b.player]);
  let row={...job};
  try{
   const result=playBattle({seed:job.seed,p1:flip?foe.sets:t.sets,p2:flip?t.sets:foe.sets,players:trace.players,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});
   const own=result[job.side],proof=audit(result,trace.decisions),log=parseBattleLog(result.log,job.side);
   const freezeDry=result.log.flatMap(l=>String(l).split(/\r?\n/)).filter(l=>l.startsWith('|move|'+job.side)&&l.includes('|Freeze-Dry|')).length;
   Object.assign(row,{audit:proof,submitted,brought:own.brought,leads:own.leads,preview,win:proof.valid?result.winner===job.side:null,
    commander:log.commander.length>0,activationLines:log.commander,veilEvents:log.veil,firstVeilTurn:log.firstVeil,veil:log.firstVeil!==null,freezeDry,electricMoves:log.electricMoves,megaTurn:own.stats.megaTurn,turns:result.turns,termination:result.endedBy});
  }catch(err){Object.assign(row,{audit:{valid:false},win:null,commander:null,error:String(err.stack??err)})}
  rows.push(row);subset.push(row);fs.appendFileSync(out+'/games.jsonl',JSON.stringify(row)+'\n');
  if(rows.length%128===0)console.log('progress',rows.length,'phase',job.phase);
 }
 console.log('verified phase',batch[0]?.phase,JSON.stringify(verifyCells(batch,subset)));
 return subset;
}
const key=r=>[r.team,r.foe,r.mode,r.side,r.rep].join('|');
const metric=rs=>({games:rs.length,wins:rs.filter(r=>r.win).length,rate:rs.length?rs.filter(r=>r.win).length/rs.length:null,
 commander:rs.filter(r=>r.commander).length,veil:rs.filter(r=>r.veil).length,turnOneVeil:rs.filter(r=>r.firstVeilTurn===1).length,freezeDry:rs.reduce((s,r)=>s+(r.freezeDry||0),0),electricMoves:rs.reduce((s,r)=>s+(r.electricMoves||0),0)});
function compare(rs,baselineProfile,trialProfile,allowLeadChange=false){
 const base=rs.filter(r=>r.profile===baselineProfile),trial=rs.filter(r=>r.profile===trialProfile);
 assert.equal(base.length,trial.length);const ref=new Map(base.map(r=>[key(r),r]));assert.equal(ref.size,base.length);
 const paired=trial.map(r=>{
  const b=ref.get(key(r));assert(b);
  if(allowLeadChange)assert.equal(slotKey(r.submitted),slotKey(b.submitted));else assert.deepEqual(r.submitted,b.submitted,'Veil trial altered preview');
  return {team:r.team,mode:r.mode,stratum:r.stratum,delta:Number(r.win)-Number(b.win)};
 });
 const gains=paired.filter(r=>r.delta===1).length,losses=paired.filter(r=>r.delta===-1).length;
 const groups=[...new Set(paired.map(r=>r.team+'|'+r.mode))];
 const modeDelta=Object.fromEntries(groups.map(g=>{const p=paired.filter(r=>r.team+'|'+r.mode===g);return [g,p.reduce((s,r)=>s+r.delta,0)/p.length]}));
 const stratumDelta=Object.fromEntries(['electric','general'].map(g=>{const p=paired.filter(r=>r.stratum===g);return [g,p.reduce((s,r)=>s+r.delta,0)/p.length]}));
 return {profile:trialProfile,...metric(trial),gain:(gains-losses)/paired.length,gains,losses,modeDelta,stratumDelta};
}
function eligibleChange(r){return r.gain>=protocol.profileMinimumGain&&Object.values(r.modeDelta).every(v=>v>=-protocol.maximumRosterRegression)&&Object.values(r.stratumDelta).every(v=>v>=-0.05)}
function rankTeams(rs,ts,profile){
 return ts.map(t=>{
  const rr=rs.filter(r=>r.team===t.id&&r.profile===profile),natural=metric(rr.filter(r=>r.mode==='natural')),independent=metric(rr.filter(r=>r.mode==='independent'));
  const electricNatural=metric(rr.filter(r=>r.stratum==='electric'&&r.mode==='natural')),electricIndependent=metric(rr.filter(r=>r.stratum==='electric'&&r.mode==='independent')),
   generalNatural=metric(rr.filter(r=>r.stratum==='general'&&r.mode==='natural')),generalIndependent=metric(rr.filter(r=>r.stratum==='general'&&r.mode==='independent'));
  assert([electricNatural,electricIndependent,generalNatural,generalIndependent].every(x=>x.games));
  const electricMean=(electricNatural.rate+electricIndependent.rate)/2,generalMean=(generalNatural.rate+generalIndependent.rate)/2;
  return {id:t.id,ice:t.ice,flex:t.flex,natural,independent,electricNatural,electricIndependent,generalNatural,generalIndependent,electricMean,generalMean,
   score:(electricMean+generalMean)/2,worst:Math.min(electricNatural.rate,electricIndependent.rate,generalNatural.rate,generalIndependent.rate)};
 }).sort((a,b)=>b.score-a.score||b.worst-a.worst||teams.findIndex(t=>t.id===a.id)-teams.findIndex(t=>t.id===b.id));
}
const smokeFit=run(plan('veil-fit',references,fitting,protocol.profiles));
assert(smokeFit.some(r=>r.commander),'missing Commander telemetry');
const veilFits=protocol.profiles.map(p=>compare(smokeFit,'baseline+baseline',p+'+baseline'));
const veilSelected=veilFits.filter(r=>r.profile!=='baseline+baseline'&&eligibleChange(r)).sort((a,b)=>b.gain-a.gain||protocol.profiles.indexOf(a.profile.split('+')[0])-protocol.profiles.indexOf(b.profile.split('+')[0]))[0]?.profile.split('+')[0]??'baseline';
save('veil-fit',{selected:veilSelected,ranking:veilFits});console.log('VEIL_FIT '+JSON.stringify({veilSelected,veilFits}));
// Freeze both baseline and prespecified challenger rankings before validation.
const trialProfiles=[...new Set(['baseline',veilSelected])];
const flexFit=run(plan('flex-fit',teams,fitting,trialProfiles));
const fitRankings=Object.fromEntries(trialProfiles.map(p=>[p,rankTeams(flexFit,teams,p+'+baseline')]));
const finalists=[...new Set([...trialProfiles.flatMap(p=>['froslass','ninetales','ninetales_fd'].flatMap(ice=>fitRankings[p].filter(t=>t.ice===ice).slice(0,protocol.finalistsPerIce).map(t=>t.id))),...protocol.referenceIds])].map(id=>teams.find(t=>t.id===id));
save('fit-ranking',{fitRankings,finalists:finalists.map(t=>t.id)});console.log('ELECTRIC_FIT '+JSON.stringify({finalists:finalists.map(t=>t.id),fitRankings: Object.fromEntries(trialProfiles.map(p=>[p,fitRankings[p].map(t=>({id:t.id,score:t.score,electricMean:t.electricMean,generalMean:t.generalMean}))]))}));
// Lead exploration changes pair only, not brought four, and is selected on fitting only.
const leadFit=run(plan('lead-fit',[...finalists,kaede],stratifiedSubset(fitting),[veilSelected],protocol.leadProfiles));
const leadBase=veilSelected+'+baseline',leadRanking=protocol.leadProfiles.map(p=>compare(leadFit,leadBase,veilSelected+'+'+p,true));
const leadSelected=leadRanking.filter(r=>r.profile!==leadBase&&eligibleChange(r)).sort((a,b)=>b.gain-a.gain||protocol.leadProfiles.indexOf(a.profile.split('+')[1])-protocol.leadProfiles.indexOf(b.profile.split('+')[1]))[0]?.profile.split('+')[1]??'baseline';
save('lead-fit',{leadSelected,leadRanking});console.log('LEAD_FIT '+JSON.stringify({leadSelected,leadRanking}));
const veilVal=run(plan('veil-validation',references,validation,trialProfiles));
const veilValidation=compare(veilVal,'baseline+baseline',veilSelected+'+baseline');
const retainedVeil=veilSelected!=='baseline'&&eligibleChange(veilValidation)?veilSelected:'baseline';
const flexVal=run(plan('flex-validation',finalists,validation,trialProfiles));
const leadVal=run(plan('lead-validation',[...finalists,kaede],stratifiedSubset(validation),[veilSelected],[...new Set(['baseline',leadSelected])]));
const leadValidation=compare(leadVal,leadBase,veilSelected+'+'+leadSelected,true);
const retainedLead=retainedVeil===veilSelected&&leadSelected!=='baseline'&&eligibleChange(leadValidation)?leadSelected:'baseline';
const validationRankings=Object.fromEntries(trialProfiles.map(p=>[p,rankTeams(flexVal,finalists,p+'+baseline')]));
// Headline is separate (not electric stratum validation): pre-frozen finalists on the retained diagnostic profile.
const heads=run(plan('headline',finalists,[headline],[retainedVeil],[retainedLead],protocol.headlineReplicates));
const headlineResults=finalists.map(t=>({id:t.id,natural:metric(heads.filter(r=>r.team===t.id&&r.mode==='natural')),independent:metric(heads.filter(r=>r.team===t.id&&r.mode==='independent'))}));
const verified=verifyCells(jobs,rows);
const summary={scope:'offline internal diagnostic only; no promotion, no Arena',verified,candidateCount:teams.length,electricPerSplit:en,generalPerSplit:gn,
 veilFits,veilSelected,veilValidation,retainedVeil,leadRanking,leadSelected,leadValidation,retainedLead,fitRankings,validationRankings,headlineResults,
 limits:['Only 31 fixed builds; not exhaustive; opponent Stat Points inferred','Previous tournament source consulted; composition-disjoint from phase 1/2 panels, not unseen human evaluation','Selected lead trials preserve four; not full all-pair exploration on new roster','Random seeds paired by side; headline repeated separately; no independent policy certification','Light Clay comparison uses exact matching spread and moveset except Encore vs Freeze-Dry']};
save('summary',summary);console.log('OVERNIGHT_SUMMARY '+JSON.stringify(summary));
