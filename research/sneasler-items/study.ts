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
import {parseBattleLog} from './parse-log.mjs';
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const src='../research/sneasler-items',out='../reports/sneasler-items';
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
assert.equal(protocol.schema,'pokeprotocol.sneasler-items.v1');assert.equal(hash(bytes),protocol.sourceSha256);
const teams=Object.entries(protocol.teams).map(([id,t]:[string,any])=>({id,ice:t.ice,variant:t.variant,sets:importTeam(t.paste)}));
assert.equal(teams.length,15);
for(const t of teams){
 assert.equal(t.sets.length,6);assert(t.sets.every(s=>Object.values(s.evs).reduce((a,b)=>a+b,0)===66));
 const v=validateTeam(t.sets);assert(v.ok,t.id+': '+JSON.stringify(v.problems));
 for(const i of [0,1,2,4])assert.deepEqual(t.sets[i],teams[0].sets[i],'locked core drift');
 assert.deepEqual(t.sets[3],teams.find(x=>x.ice===t.ice).sets[3]);
 if(t.variant!=='heatran')assert(t.sets[5].species==='Sneasler'&&!t.sets[5].item.includes('Seed'));
}
const headline=field.find(x=>x.headline);assert(headline);
const oldOrder=(xs,salt)=>[...xs].sort((a,b)=>hash(salt+'|'+a.composition).localeCompare(hash(salt+'|'+b.composition)));
const used1=new Set([headline.composition,...oldOrder(field.filter(x=>!x.headline),'scoring-foundation-v1').slice(0,23).map(x=>x.composition)]);
const used2=new Set([...used1,...oldOrder(field.filter(x=>!used1.has(x.composition)),'ice-flex-v2').slice(0,32).map(x=>x.composition)]);
const old3=oldOrder(field.filter(x=>!used2.has(x.composition)),'overnight-veil-v1');
const contains=(x,ns)=>x.sets.some(s=>ns.includes(sd.species.get(s.species).baseSpecies));
const electric=x=>contains(x,['Raichu','Regieleki']),primarina=x=>contains(x,['Primarina']);
const used=new Set([...used2,...old3.filter(electric).slice(0,20).map(x=>x.composition),...old3.filter(x=>!electric(x)).slice(0,12).map(x=>x.composition)]);
assert.equal(used.size,88);
const fresh=oldOrder(field.filter(x=>!used.has(x.composition)),'sneasler-items-v1');
assert(fresh.length>=protocol.minimumRemainingRosters,'insufficient unused compositions');
assert(primarina(headline),'expected Primarina headline roster');
const primStress=[headline,...oldOrder(field.filter(x=>used.has(x.composition)&&!x.headline&&primarina(x)),'sneasler-primarina-v1').slice(0,protocol.primarinaStressCount-1)];
assert.equal(primStress.length,protocol.primarinaStressCount);
assert.equal(new Set([...fresh,...primStress].map(x=>x.composition)).size,fresh.length+primStress.length);
const sentinelElectric=fresh.find(electric);assert(sentinelElectric);
const sentinelWater=primStress[0];
save('frozen-panel',{sourceSha256:hash(bytes),protocolSha256:hash(fs.readFileSync(src+'/protocol.json')),format:FORMAT_ID,pins:PINS,teams,fresh,primStress,previouslyUsed:[...used],sentinels:[sentinelElectric.id,sentinelWater.id],reject,dupes});
const jobs=[],rows=[],zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
function plan(phase,rosters,opponents,reps=1,modes=['natural','independent']){
 const batch=[];
 for(const t of rosters)for(const foe of opponents)for(const mode of modes)for(let rep=0;rep<reps;rep++)for(const side of ['p1','p2']){
  const seed='sneasler-items-v1|'+foe.id+'|'+side+'|'+rep;
  batch.push({id:[phase,t.id,foe.id,mode,side,rep].join('|'),phase,team:t.id,foe:foe.id,side,rep,mode,seed,profile:'baseline',
    force:mode==='independent'?[2,3,4,5]:null,noCommander:mode==='independent',electric:electric(foe),primarina:primarina(foe),headline:foe.headline});
 }
 return batch;
}
function run(batch){
 jobs.push(...batch);save('planned-cells',jobs);
 const complete=[];
 for(const job of batch){
  const t=teams.find(x=>x.id===job.team),foe=field.find(x=>x.id===job.foe),flip=job.side==='p2',usSeed=hash32(job.seed+'us');
  const us=makePlayer({type:'heuristic'},dex,usSeed),them=makePlayer({type:'heuristic'},dex,hash32(job.seed+'them'));
  const orig=us.player.preview.bind(us.player);let submitted,preview;
  us.player.preview=info=>{
   const raw=orig(info),publicInfo={...info,oppTeam:info.oppTeam.map(s=>({...s,evs:zero}))},u=rng(usSeed)();
   const baseline=analyzeTrialPreview(dex,publicInfo,u,{});
   assert.equal(encodePreview(baseline.chosen),raw,'baseline preview mismatch');
   const conditional=job.force?analyzeTrialPreview(dex,publicInfo,u,{},job.force):baseline;
   submitted=job.lead?[...job.lead,...job.referenceOrder.filter(i=>!job.lead.includes(i))]:conditional.chosen;
   assert.equal(slotKey(submitted),slotKey(conditional.chosen));
   preview={baseline:baseline.chosen,conditional:conditional.chosen,chosen:submitted,leadScores:conditional.leadScores};
   return encodePreview(submitted);
  };
  const [a,b]=flip?[them,us]:[us,them],trace=tracePlayers([a.player,b.player]);
  let row={...job};
  try{
   const result=playBattle({seed:job.seed,p1:flip?foe.sets:t.sets,p2:flip?t.sets:foe.sets,players:trace.players,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});
   const own=result[job.side],proof=audit(result,trace.decisions),log=parseBattleLog(result.log,job.side);
   const lines=result.log.flatMap(l=>String(l).split(/\r?\n/));
   const sideMove=(line,species,move)=>{const p=line.split('|');return p[1]==='move'&&p[2]?.startsWith(job.side)&&p[2]?.includes(species)&&p[3]===move};
   const uturn=lines.filter(l=>sideMove(l,'Sneasler','U-turn')).length;
   const directPoison=lines.filter(l=>l.includes('Poison Touch')&&l.includes('Sneasler')&&(l.includes('[of] '+job.side)||l.split('|')[2]?.startsWith(job.side)));
   const herb=lines.filter(l=>l.startsWith('|-enditem|'+job.side)&&l.includes('Sneasler')&&l.includes('White Herb'));
   const unburden=lines.filter(l=>l.includes('Unburden')&&l.includes('Sneasler')&&l.split('|')[2]?.startsWith(job.side));
   Object.assign(row,{audit:proof,win:proof.valid?result.winner===job.side:null,submitted,brought:own.brought,leads:own.leads,preview,
    commander:log.commander.length>0,veil:log.firstVeil!==null,firstVeilTurn:log.firstVeil,veilEvents:log.veil,
    uturn,herb,unburden,directPoison,freezeDry:lines.filter(l=>sideMove(l,'Ninetales','Freeze-Dry')).length,
    sneaslerBrought:t.variant!=='heatran'&&own.brought.includes(5),sneaslerLed:t.variant!=='heatran'&&own.leads.includes(5),turns:result.turns});
   if(job.lead)assert.equal(slotKey(row.leads),slotKey(job.lead));
  }catch(err){Object.assign(row,{audit:{valid:false},win:null,commander:null,error:String(err.stack??err)})}
  rows.push(row);complete.push(row);fs.appendFileSync(out+'/games.jsonl',JSON.stringify(row)+'\n');
  if(rows.length%128===0)console.log('progress',rows.length,job.phase);
 }
 console.log('verified phase',batch[0]?.phase,JSON.stringify(verifyCells(batch,complete)));
 return complete;
}
const key=r=>[r.foe,r.mode,r.side,r.rep].join('|');
const metric=rs=>({games:rs.length,wins:rs.filter(r=>r.win).length,rate:rs.length?rs.filter(r=>r.win).length/rs.length:null,
 sneaslerBrought:rs.filter(r=>r.sneaslerBrought).length,sneaslerLed:rs.filter(r=>r.sneaslerLed).length,veil:rs.filter(r=>r.veil).length,turnOneVeil:rs.filter(r=>r.firstVeilTurn===1).length,
 uturn:rs.reduce((s,r)=>s+r.uturn,0),whiteHerbConsumed:rs.filter(r=>r.herb.length).length,observedUnburdenLog:rs.filter(r=>r.unburden.length).length,observedPoisonTouchLog:rs.filter(r=>r.directPoison.length).length,freezeDry:rs.reduce((s,r)=>s+r.freezeDry,0)});
function rank(rs){
 return teams.map(t=>{
  const x=rs.filter(r=>r.team===t.id),natural=metric(x.filter(r=>r.mode==='natural')),independent=metric(x.filter(r=>r.mode==='independent'));
  const perElectric=metric(x.filter(r=>r.electric)),perPrimarina=metric(x.filter(r=>r.primarina)),headline=metric(x.filter(r=>r.headline));
  return {id:t.id,ice:t.ice,variant:t.variant,natural,independent,perElectric,perPrimarina,headline,mean:(natural.rate+independent.rate)/2};
 }).sort((a,b)=>b.mean-a.mean);
}
function paired(rs){
 return teams.filter(t=>!['heatran','white_unburden'].includes(t.variant)).map(t=>{
  const base=rs.filter(r=>r.team===t.ice+'__white_unburden'),trial=rs.filter(r=>r.team===t.id),m=new Map(base.map(r=>[key(r),r]));
  assert.equal(base.length,trial.length);
  const deltas=trial.map(r=>{const b=m.get(key(r));assert(b);return {mode:r.mode,delta:Number(r.win)-Number(b.win)}});
  return {id:t.id,gain:deltas.reduce((s,r)=>s+r.delta,0)/deltas.length,
   naturalGain:deltas.filter(r=>r.mode==='natural').reduce((s,r)=>s+r.delta,0)/(deltas.length/2),
   independentGain:deltas.filter(r=>r.mode==='independent').reduce((s,r)=>s+r.delta,0)/(deltas.length/2),
   gains:deltas.filter(r=>r.delta===1).length,losses:deltas.filter(r=>r.delta===-1).length};
 });
}
const freshRows=run(plan('unused-field',teams,fresh));
const stressRows=run(plan('primarina-stress',teams,primStress,protocol.primarinaStressReplicates));
const allBase=[...freshRows,...stressRows];
const leadJobs=plan('independent-leads',teams.filter(t=>t.variant!=='heatran'),[sentinelElectric,sentinelWater],1,['independent']).flatMap(j=>{
 const ref=allBase.find(r=>r.team===j.team&&key(r)===key(j));assert(ref);
 const four=ref.submitted,sorted=[...four].sort((a,b)=>a-b),pairs=[];
 for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)pairs.push([sorted[a],sorted[b]]);
 return pairs.map(lead=>({...j,id:j.id+'|'+lead.join(''),force:four,lead,referenceOrder:four}));
});
const leads=run(leadJobs);
const leadRows=[];
for(const g of plan('independent-leads',teams.filter(t=>t.variant!=='heatran'),[sentinelElectric,sentinelWater],1,['independent'])){
 const ref=allBase.find(r=>r.team===g.team&&key(r)===key(g)),rs=leads.filter(r=>r.team===g.team&&key(r)===key(g));assert.equal(rs.length,6);
 const same=rs.find(r=>slotKey(r.leads)===slotKey(ref.leads));assert(same);assert.deepEqual(same.submitted,ref.submitted);assert.equal(same.win,ref.win);
 const iceSneasler=rs.find(r=>slotKey(r.leads)==='3,5');assert(iceSneasler);
 leadRows.push({team:g.team,foe:g.foe,side:g.side,baselineWin:ref.win,iceSneaslerWin:iceSneasler.win,iceSneaslerVeil:iceSneasler.veil,iceSneaslerTurnOneVeil:iceSneasler.firstVeilTurn===1,oracle:rs.some(r=>r.win)});
}
const leadReport=teams.filter(t=>t.variant!=='heatran').map(t=>{const r=leadRows.filter(x=>x.team===t.id);return {id:t.id,games:r.length,baselineWins:r.filter(x=>x.baselineWin).length,iceSneaslerWins:r.filter(x=>x.iceSneaslerWin).length,iceSneaslerVeil:r.filter(x=>x.iceSneaslerVeil).length,iceSneaslerTurnOneVeil:r.filter(x=>x.iceSneaslerTurnOneVeil).length,oracle:r.filter(x=>x.oracle).length}});
const verified=verifyCells(jobs,rows);
const summary={scope:'internal diagnostic only; no promotion or Arena',verified,freshOpponents:fresh.length,primarinaStressOpponents:primStress.length,fresh:rank(freshRows),stress:rank(stressRows),pairedFresh:paired(freshRows),pairedStress:paired(stressRows),leadReport,limits:['Previously consulted public field; 34-ish rosters excluded from earlier internal splits, not unseen human validation','Primarina stress from prior-used rosters, disjoint from remaining panel; repeated seeds are not independent opponents','One fixed spread per item package; Choice profiles differ in moves as well as item/ability','Native status/item lines may omit passive activation; observed message counts are lower bounds','All six lead pairs on only two sentinel rosters; oracle not a deployable policy']};
save('summary',summary);console.log('SNEASLER_ITEM_SUMMARY '+JSON.stringify(summary));
