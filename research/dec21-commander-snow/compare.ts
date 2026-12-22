// Offline, diagnostic only. Never changes arena, training state, or main.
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
import {hash32} from '../src/engine/stats.ts';
import {tracePlayers,audit} from './native-evidence.mjs';
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const src='../research/dec21-commander-snow',out='../reports/commander-snow';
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
const candidates=JSON.parse(fs.readFileSync(src+'/candidates.json','utf8')),legal={},invalidCandidates={};
for(const [id,paste] of Object.entries(candidates)){
 try{
  const sets=importTeam(paste);assert.equal(sets.length,6);
  assert(sets[0].species==='Dondozo'&&sets[1].ability==='Commander');
  assert(sets.every(s=>Object.values(s.evs).reduce((a,b)=>a+b,0)===66));
  const v=validateTeam(sets);assert(v.ok,JSON.stringify(v.problems));legal[id]=sets;
 }catch(err){invalidCandidates[id]=String(err.message)}
}
save('field',{sourceSha256:hash(bytes),scope:'preliminary published top-cut sheets, native team legality checked here; inferred SP; not an independently certified observed-field promotion panel',format:FORMAT_ID,pins:PINS,events:events.length,field,reject,dupes,invalidCandidates});
assert(field.length>0&&field.some(x=>x.headline),'No valid headline opponent or field');
assert(legal.perish_control&&legal.froslass_heat_corv,'Control or leading candidate illegal; no comparison');
const jsonl=out+'/games.jsonl';
const rows=[];
let count=0;
const headline=field.find(x=>x.headline);
for(const foe of field) for(let rep=0;rep<(foe.headline?8:1);rep++) for(const flip of [false,true]) {
 const seed='commander-snow-dec21|'+foe.id+'|'+rep+'|'+Number(flip);
 for(const [id,team] of Object.entries(legal)){
  const side=flip?'p2':'p1';
  let row={id,foe:foe.id,event:foe.event,placing:foe.placing,rep,side,headline:foe.headline,seed};
  try{
   const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us')),them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
   const [a,b]=flip?[them,us]:[us,them],trace=tracePlayers([a.player,b.player]);
   const result=playBattle({seed,p1:flip?foe.sets:team,p2:flip?team:foe.sets,
    players:trace.players,assume:[a.assume,b.assume],maxTurns:180});
   const own=result[side],evidence=audit(result,trace.decisions);
   Object.assign(row,{audit:evidence,valid:evidence.valid,win:evidence.valid?result.winner===side:null,
    winner:result.winner??null,terminal:result.endedBy,turns:result.turns,
    brought:own.brought.map(i=>team[i].species),leads:own.leads.map(i=>team[i].species),megaTurn:own.stats.megaTurn,
    commander:Array.isArray(result.log)?result.log.some(l=>l.startsWith('|-activate|'+side)&&l.includes('Commander')):null});
  }catch(err){Object.assign(row,{valid:false,win:null,error:String(err.message)})}
  rows.push(row);fs.appendFileSync(jsonl,JSON.stringify(row)+'\n');
  if(++count%64===0)console.log('progress',count,'of',Object.keys(legal).length*(field.length+7)*2);
 }
}
const counts=(rs,key)=>Object.fromEntries([...new Set(rs.flatMap(r=>r[key]??[]))].sort().map(k=>[k,rs.reduce((n,r)=>n+Number((r[key]??[]).includes(k)),0)]));
const summaries=Object.keys(legal).map(id=>{
 const all=rows.filter(x=>x.id===id),valid=all.filter(x=>x.valid),normal=valid.filter(x=>x.rep===0),head=valid.filter(x=>x.headline);
 const matchups=field.map(foe=>{const xs=normal.filter(x=>x.foe===foe.id);return {foe:foe.id,event:foe.event,placing:foe.placing,wins:xs.filter(x=>x.win).length,games:xs.length};});
 return {id,games:all.length,valid:valid.length,wins:valid.filter(x=>x.win).length,
  fieldWins:normal.filter(x=>x.win).length,fieldGames:normal.length,headlineWins:head.filter(x=>x.win).length,headlineGames:head.length,
  commander:valid.filter(x=>x.commander===true).length,commanderLogAvailable:valid.filter(x=>x.commander!==null).length,mega:valid.filter(x=>x.megaTurn!=null).length,brought:counts(valid,'brought'),leads:counts(valid,'leads'),matchups};
});
const summary={scope:'diagnostic only; one paired seed per unique legal roster, eight against headline winner; no promotion; inferred SP; published top-cut sheets are not the full top-half archive; selection by heuristic',format:FORMAT_ID,sourceSha256:hash(bytes),candidates:Object.keys(legal),invalidCandidates,opponents:field.length,rejectedSheets:reject.length,duplicateCompositions:dupes.length,headline:headline.id,total:rows.length,invalid:rows.filter(r=>!r.valid).length,allNativeEvidenceValid:rows.every(r=>r.valid),summaries};
save('summary',summary);
console.log(JSON.stringify({...summary,summaries:summaries.map(({matchups,...s})=>s)}));
assert(summary.allNativeEvidenceValid,'Incomplete native evidence; do not promote or rank as validated');
