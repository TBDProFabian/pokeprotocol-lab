// Stage in champions-lab/scripts after the pinned M-D offline setup.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,packTeam,validateTeam} from '../src/engine/sets.ts';
import {PS} from '../src/engine/vendor.ts';
import {unitOf} from '../src/engine/policy/preview.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {audit,tracePlayers} from '../../research/shared/native-evidence.mjs';
import {adapt,loadHistory} from '../../research/adaptive/preview.mjs';
import {fingerprint} from '../../arena/roster.mjs';

process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex();
const read=path=>fs.readFileSync('../'+path,'utf8');
const digest=data=>createHash('sha256').update(data).digest('hex');
const trainers=Object.entries({Reina:'commander-20261217',Kaede:'chimera-control'}).map(([trainer,fixture])=>{
 const paste=read('arena/'+fixture+'.txt');
 const raw=PS.Teams.import(paste);
 // Match supervised-trial.ts transport hashing, including shiny flags.
 const team=importTeam(paste).map((s,i)=>raw[i].shiny?{...s,shiny:true}:s);
 assert(validateTeam(team).ok);
 return {trainer,team,teamHash:digest(packTeam(team))};
});

function sheets(file){
 return JSON.parse(read('research/dec17/'+file+'.json')).flatMap(event=>event.teams.map((rows,index)=>{
  const team=importTeam(rows.map(([mon,item,ability,nature,moves])=>
   mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n'));
  for(const s of team)s.evs=unitOf(dex,s,true).set.evs;
  return {id:event.url.split('/').pop()+'-'+(index+1),index,team,
   roster:team.map(s=>s.species).sort().join('|'),key:fingerprint(team),
   hard:team.some(s=>s.moves.some(m=>['Haze','Clear Smog'].includes(m)))};
 }));
}
const manifest=JSON.parse(read('research/adaptive/replication-manifest.json'));
assert.equal(manifest.schema,'pokeprotocol.adaptive-replication.v1');
for(const file of ['field','check']){
 const data=Buffer.from(read('research/dec17/'+file+'.json'),'utf8');
 const hash=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
 assert.equal(hash,manifest.sourceBlobs[file],'frozen source changed');
}
const archive=[...sheets('field'),...sheets('check')];
const byId=id=>{
 const rows=archive.filter(f=>f.id===id);
 assert.equal(rows.length,1,'missing or duplicate sheet '+id);
 return rows[0];
};
const excluded=manifest.excludedV1.map(byId);
const panel=manifest.panel.map(([group,id])=>({...byId(id),group}));
assert.equal(panel.length,12);
assert.equal(new Set(panel.map(f=>f.roster)).size,12);
assert.equal(new Set(panel.map(f=>f.key)).size,12);
for(const f of panel){
 assert(f.key&&validateTeam(f.team).ok,f.id);
 assert(!excluded.some(x=>x.roster===f.roster||x.key===f.key),'v1 overlap '+f.id);
 assert.equal(f.hard,f.group==='hard','counter classification '+f.id);
}
const seedFor=(phase,t,f,i)=>[manifest.seedPrefix,phase,t.trainer,f.id,i].join('|');
const slots=choice=>choice.slice(5).split('').map(n=>Number(n)-1);
const encode=slots=>'team '+slots.map(n=>n+1).join('');

function preview(player,t,foe,side,history){
 const info={side,myTeam:t.team,oppTeam:foe.team.map(s=>({...s,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}}))};
 const original=player.preview(info);
 return adapt(original,info,t.trainer,t.teamHash,history)!==original;
}

assert.equal(process.argv.length,2);
const start=performance.now();
const historySeeds=new Set(),testSeeds=new Set();
const totals={history:0,baseline:0,adaptive:0};
function play(t,foe,i,mode,history=null){
 const seed=seedFor(mode==='history'?'history':'test',t,foe,i);
 const flip=i%2===1,side=flip?'p2':'p1',other=flip?'p1':'p2';
 const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us'));
 const them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
 const base=us.player.preview.bind(us.player);
 let original,selected,previewMs,adaptMs=0;
 us.player.preview=info=>{
  assert.equal(info.side,side);
  const begin=performance.now();
  original=base(info);
  assert.match(original,/^team [1-6]{4}$/);
  selected=original;
  if(mode==='history'&&i%4>=2){
   const [a,b,c,d]=slots(original);
   selected=encode([a,c,b,d]);
  }else if(mode==='adaptive'){
   const tick=performance.now();
   selected=adapt(original,info,t.trainer,t.teamHash,history);
   adaptMs=performance.now()-tick;
  }
  previewMs=performance.now()-begin;
  assert.deepEqual(slots(selected).sort(),slots(original).sort());
  return selected;
 };
 const [a,b]=flip?[them,us]:[us,them];
 const trace=tracePlayers([a.player,b.player]);
 const begin=performance.now();
 const r=playBattle({seed,keepLog:true,maxTurns:180,p1:flip?foe.team:t.team,p2:flip?t.team:foe.team,
  players:trace.players,assume:[a.assume,b.assume]});
 const gameMs=performance.now()-begin;
 const report=audit(r,trace.decisions);
 assert(report.valid,JSON.stringify({seed,mode,report}));
 totals[mode]+=report.attempts;
 assert.equal(r.seed,seed);
 assert.deepEqual(r[side].brought,slots(selected));
 assert.deepEqual(r[side].leads,slots(selected).slice(0,2));
 const opening=(sid,team)=>r[sid].leads.map((n,position)=>({position,species:team[n].species}));
 const openings={[side]:opening(side,t.team),[other]:opening(other,foe.team)};
 let turn=0,commander='absent';
 for(const line of r.log){
  if(line.startsWith('|turn|'))turn=Number(line.split('|')[2]);
  if(line.startsWith('|-activate|'+side)&&line.includes('ability: Commander')){
   commander=turn===0?'opening':'later';
   break;
  }
 }
 return {seed,side,original,selected,openings,win:r.winner===side,commander,
  lead:openings[side].map(x=>x.species).sort().join('/'),gameMs,previewMs,adaptMs};
}

const simulated=[];
for(const t of trainers)for(const foe of panel.filter(f=>f.group!=='unseen'))for(let i=0;i<manifest.historyPerRoster;i++){
 const r=play(t,foe,i,'history');
 historySeeds.add(r.seed);
 simulated.push({source:{kind:'synthetic'},room:r.seed,trainer:t.trainer,teamHash:t.teamHash,
  format:'gen9championsvgc2026regmdots',outcome:r.win?'win':'loss',reasons:[],
  observation:{schema:'synthetic.openings.v1',ownSide:r.side,openings:r.openings,rosterFingerprint:foe.key}});
}
assert.equal(historySeeds.size,manifest.expected.history);
const history=loadHistory('--synthetic',simulated);
assert.equal(history?.length,manifest.expected.history);
const frozen=digest(JSON.stringify(history));
const historyMs=performance.now()-start;
console.log('Synthetic history frozen',history.length,totals.history);
const pairs=[];
for(const t of trainers)for(const foe of panel)for(let i=0;i<manifest.testPairsPerRoster;i++){
 const seed=seedFor('test',t,foe,i);
 assert(!historySeeds.has(seed)&&!testSeeds.has(seed));
 testSeeds.add(seed);
 const modes=i%4<2?['baseline','adaptive']:['adaptive','baseline'];
 const runs=Object.fromEntries(modes.map(mode=>[mode,play(t,foe,i,mode,history)]));
 const {baseline:b,adaptive:a}=runs;
 assert.equal(a.original,b.selected);
 assert.equal(a.side,b.side);
 assert.equal(a.seed,b.seed);
 if(foe.group==='unseen')assert.equal(a.selected,b.selected);
 if(a.selected===b.selected)assert.equal(a.win,b.win);
 pairs.push({...runs,trainer:t.trainer,group:foe.group,foe:foe.id});
}
assert.equal(testSeeds.size,manifest.expected.pairs);
assert.equal(history.length+2*pairs.length,manifest.expected.totalGames);
assert.equal(digest(JSON.stringify(history)),frozen);

function summarize(rows){
 const count=fn=>rows.filter(fn).length;
 function arm(mode){
  const games=rows.map(r=>r[mode]);
  const avg=k=>Number((games.reduce((s,g)=>s+g[k],0)/games.length).toFixed(4));
  const leads=[...Map.groupBy(games,g=>g.lead)].map(([lead,group])=>[lead,group.length]).sort((a,b)=>b[1]-a[1]);
  return {wins:games.filter(g=>g.win).length,top:leads[0],rillaboom:games.filter(g=>g.lead.includes('Rillaboom')).length,
   commander:Object.fromEntries(['opening','later','absent'].map(k=>[k,games.filter(g=>g.commander===k).length])),
   meanGameMs:avg('gameMs'),meanPreviewMs:avg('previewMs'),meanAdaptMs:avg('adaptMs')};
 }
 return {pairs:rows.length,changed:count(r=>r.baseline.selected!==r.adaptive.selected),
  gains:count(r=>!r.baseline.win&&r.adaptive.win),losses:count(r=>r.baseline.win&&!r.adaptive.win),
  baseline:arm('baseline'),adaptive:arm('adaptive')};
}
const results={};
for(const {trainer} of trainers){
 const rows=pairs.filter(p=>p.trainer===trainer);
 results[trainer]={repeated:summarize(rows.filter(p=>p.group!=='unseen')),
  hard:summarize(rows.filter(p=>p.group==='hard')),unseen:summarize(rows.filter(p=>p.group==='unseen'))};
}
const perRoster=Object.fromEntries(trainers.map(t=>[t.trainer,Object.fromEntries(panel.map(f=>[f.id,summarize(pairs.filter(p=>p.trainer===t.trainer&&p.foe===f.id))]))]));
const summary={scope:'synthetic adaptive replication; v1 roster-disjoint, archived development sheets',manifest,perRoster,panel:panel.map(f=>[f.group,f.id]),historyGames:history.length,
 evaluationPairs:pairs.length,verifiedAttempts:totals,invalid:0,rejected:0,recovered:0,defaults:0,fallbacks:0,
 historyMs,elapsedMs:performance.now()-start,results};
fs.mkdirSync('../reports/adaptive-replication',{recursive:true});
fs.writeFileSync('../reports/adaptive-replication/summary.json',JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary));
