import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {PS} from '../src/engine/vendor.ts';
import {PINS,FORMAT_ID} from '../src/engine/pins.ts';
import {validateTeam,exportTeam,importTeam,packTeam} from '../src/engine/sets.ts';
import {runBattles} from '../src/engine/runner.ts';
import {assessSet} from './discovery_usage_gate.ts';
import {digest,openJournal,researchSpread,classifyTrack,stableCertification} from './core.mjs';
import {applyEdits,cannotCatch,contextualProposal,matchupKey} from './policy.mjs';
import {proposals} from './proposals.mjs';

const [repo,checkpointRoot,output,certificateFile,budgetText='240']=process.argv.slice(2);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const cap=Number(budgetText);
assert(Number.isSafeInteger(cap)&&cap>0&&cap<=240);
assert(process.env.POKEPROTOCOL_BATTLE_EVIDENCE==='1'&&process.env.LAB_NO_FASTPATH==='1');
const certificate=read(certificateFile), compilePath=path.join(path.dirname(certificateFile),'gate-compile.json');
assert.equal(createHash('sha256').update(fs.readFileSync(compilePath)).digest('hex'),certificate.compileReceiptSha256);
const sourceFiles=['screen.ts','policy.mjs','core.mjs','discovery_usage_gate.ts'];
const engine=digest({pins:PINS,certification:stableCertification(certificate,read(compilePath)),runtime:process.version,
 dex:digest(read('data/dex.json')),sources:sourceFiles.map(file=>fs.readFileSync(path.join('scripts',file),'utf8')),
 runtimeSources:['battle','job','players','runner','worker','policy/heuristic','stats'].map(
  file=>fs.readFileSync('src/engine/'+file+'.ts','utf8'))});
assert(!fs.existsSync('data/field.json'),'Screen must use the default certified worker prior');
fs.mkdirSync(output,{recursive:true});
const lock=path.join(output,'.active');
fs.mkdirSync(lock);
fs.writeFileSync(path.join(lock,'pid'),String(process.pid));
const hashSnapshot=read(path.join(repo,'audit/011/generations.json'));
const dex=PS.Dex.forFormat(FORMAT_ID);
const nativeMove=name=>dex.moves.get(name);
const player={type:'heuristic'};
const cache=path.join(output,'cache'), permits=path.join(output,'permits');
for(const folder of [cache,permits])fs.mkdirSync(folder,{recursive:true});
const publish=(file,value)=>{
 const folder=fs.mkdtempSync(path.join(path.dirname(file),'.pending-'));
 try {
  const staged=path.join(folder,'record');
  fs.writeFileSync(staged,JSON.stringify(value,null,2)+'\n',{flag:'wx',flush:true});
  fs.linkSync(staged,file);
 } finally {fs.rmSync(folder,{recursive:true,force:true});}
};
const slice=(side,entry)=>({
 leads:entry[side].leads,brought:entry[side].brought,mega:entry[side].stats.megaTurn,switches:entry[side].stats.switches,
 commander:entry.log.some(line=>line.startsWith('|-activate|'+side)&&line.includes('Commander')),
 actions:entry.log.filter(line=>/^\|(?:turn|move|switch|-activate)\|/.test(line))
});
const profiles={};
const started=performance.now();
try {
for(const [track,edits] of Object.entries(proposals)){
 const sealed=hashSnapshot[track].status.manifest_sha256;
 const root=path.join(checkpointRoot,'checkpoint-'+sealed);
 execFileSync('python3',[path.join(repo,'research/md/persistent-evolution/checkpoint_bundle.py'),'verify',root,'--sha256',sealed]);
 const field=read(path.join(root,'field.json'));
 assert(field.observed&&field.format===FORMAT_ID);assert.deepEqual(field.engine,PINS);
 const prior=read(path.join(root,'journal','step-000010.json'));
 assert.equal(prior.id,hashSnapshot[track].status.id);
 const baseline=prior.payload.comparison.find(t=>t.id===prior.payload.candidate).sets;
 const usage=track.startsWith('discovery')?read(path.join(root,'usage.json')):null;
 const rejected={}, roster={baseline};
 const validate=sets=>{
  const verdict=validateTeam(sets);
  if(!verdict.ok)return {eligible:false,problems:verdict.problems};
  if(!sets.every(s=>researchSpread(s.evs)))return {eligible:false,problems:['Stat Point budget']};
  if(track==='discovery-exploration')return {eligible:true};
  return classifyTrack(track,sets,{validate:()=>verdict,classifyUsage:set=>assessSet(set,usage,nativeMove),
   baseSpecies:set=>dex.species.get(set.species).baseSpecies});
 };
 const tryProposal=(name,sets)=>{
  const check=validate(sets);
  if(!check.eligible){rejected[name]=check;return;}
  if(Object.values(roster).some(team=>digest(team)===digest(sets))){rejected[name]='identical executable';return;}
  roster[name]=sets;
 };
 for(const [name,changes] of Object.entries(edits)){
  let sets;
  try {sets=applyEdits(baseline,changes);}
  catch(error){rejected[name]=String(error.message);continue;}
  tryProposal(name,sets);
 }
 const context=contextualProposal(baseline,read(path.join(root,'config.json')).pool,nativeMove,sets=>validate(sets).eligible);
 if(context)tryProposal('context-bundle',context.sets);
 const panel=field.splits.development;
 const journal=openJournal(path.join(output,track),{engine,sealed,cap,track,
  retiredHoldout:prior.payload.holdoutDigest??read(path.join(root,'config.json')).continuation.retiredHoldout},
  {roster,panel,proposals:edits,rejected,context});
 let state=journal.head?.payload??{next:0,totals:Object.fromEntries(Object.keys(roster).map(name=>[name,0])),pruned:{},rows:[]};
 for(let index=state.next;index<panel.length;index++){
  const opponent=panel[index];
  const seed=digest(['012-development',opponent.id]);
  const pairs=Object.entries(roster).filter(([name])=>!Object.hasOwn(state.pruned,name))
   .flatMap(([name,sets])=>['p1','p2'].map(side=>{
    const spec={engine,p1:side==='p1'?sets:opponent.sets,p2:side==='p2'?sets:opponent.sets,
     p1Player:player,p2Player:player,seed,keepLog:true};
    return {name,side,spec,key:matchupKey(spec)};
   }));
  if(pairs.length===2&&index>=3&&Object.keys(roster).length>1)break;
  const needs=[...new Map(pairs.map(m=>[m.key,m])).values()].filter(m=>!fs.existsSync(path.join(cache,m.key+'.json')));
  const used=fs.readdirSync(permits).filter(name=>name.endsWith('.json')).reduce((n,file)=>n+read(path.join(permits,file)).length,0);
  if(used+needs.length>cap)throw Error('Game ceiling reached; completed rows and conservative permits preserved');
  if(needs.length){
   const permitFile=String(fs.readdirSync(permits).length).padStart(6,'0')+'.json';
   publish(path.join(permits,permitFile),needs.map(m=>m.key));
   const results=await runBattles(needs.map((m,id)=>({...m.spec,id})),{workers:2});
   assert.equal(results.length,needs.length);
   for(const [i,r] of results.entries()){
    assert.equal(r.id,i);
    assert(r.evidence?.selectionVerified&&['win','tie'].includes(r.evidence.termination)&&
     r.evidence.events.every(e=>e.accepted&&e.kind!=='fallback')&&r.p1.stats.invalid+r.p2.stats.invalid===0,
     'Native gate rejected '+needs[i].key);
    const payload={winner:r.winner,endedBy:r.endedBy,p1:slice('p1',r),p2:slice('p2',r)};
    publish(path.join(cache,needs[i].key+'.json'),{key:needs[i].key,payload,seal:digest(payload)});
   }
  }
  const rows=pairs.map(m=>{
   const rec=read(path.join(cache,m.key+'.json'));
   assert(rec.key===m.key&&rec.seal===digest(rec.payload));
   const {payload:r}=rec;
   return {name:m.name,side:m.side,key:m.key,opponent:opponent.id,points:r.endedBy==='tie'?.5:Number(r.winner===m.side),
    ...r[m.side]};
  });
  const totals={...state.totals},pruned={...state.pruned};
  for(const row of rows)totals[row.name]+=row.points;
  if(index>=2) for(const name of Object.keys(totals).filter(name=>name!=='baseline'&&!Object.hasOwn(pruned,name)))
   if(cannotCatch(totals[name],totals.baseline,2*(panel.length-index-1)))pruned[name]=index+1;
  state={next:index+1,totals,pruned,rows:[...state.rows,...rows]};
  journal.append(state);
 }
 const full=Object.entries(state.totals).filter(([name])=>!(name in state.pruned));
 full.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const winner=full[0][1]>state.totals.baseline?full[0][0]:'baseline';
 const paste=exportTeam(roster[winner]);
 assert.equal(packTeam(importTeam(paste)),packTeam(roster[winner]));
 fs.writeFileSync(path.join(output,track+'.txt'),paste);
 profiles[track]={context:context&&{slot:context.slot,gain:context.gain},rejected,panelGames:panel.length*2,totals:state.totals,pruned:state.pruned,winner,
  checkpoint:journal.head?.id,finished:state.next===panel.length||Object.keys(state.pruned).length===Object.keys(roster).length-1};
}
fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({engine,profiles,wallMs:performance.now()-started,
 nativeResults:fs.readdirSync(cache).filter(n=>n.endsWith('.json')).length},null,2)+'\n');
} finally {fs.rmSync(lock,{recursive:true,force:true});}
