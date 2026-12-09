import {analyzePreview as original} from '../src/engine/policy/preview.ts';
import {analyzePreview as noLead} from '../src/engine/policy/preview_no_lead.ts';
import {analyzePreview as noBonus} from '../src/engine/policy/preview_no_bonus.ts';
import {ruleSpread} from '../src/engine/priors.ts';
import {toID} from '../src/engine/dex.ts';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
const read=p=>JSON.parse(fs.readFileSync('../'+p,'utf8'));
assert(read('reports/md/migration-certification.json').passed);
const dex=loadDex();
const sets=importTeam(fs.readFileSync('../research/md/venom/baseline.txt','utf8'));
assert(validateTeam(sets).ok,JSON.stringify(validateTeam(sets).problems));
const field=read('prior-field/validated.json');
const wolfe=read('observations/md/2026-12-06-wolfe-battleroom-nejcp4rntu.json');

const groups=new Map();for(const t of field){const e=t.id.split('/')[0];const a=groups.get(e)||[];a.push(t);groups.set(e,a);}
const screen=[...groups.values()].flatMap(a=>a.sort((x,y)=>hash32('venom-v1|'+x.id)-hash32('venom-v1|'+y.id)).slice(0,2));screen.push(wolfe);

const parse=x=>importTeam(x)[0];
const venom=structuredClone(sets);venom[0]=parse("Dondozo @ Leftovers\nAbility: Unaware\nLevel: 50\nEVs: 32 HP / 32 Atk / 2 SpD\nAdamant Nature\n- Wave Crash\n- Earthquake\n- Order Up\n- Protect");venom[1]=parse("Tatsugiri @ Choice Scarf\nAbility: Commander\nLevel: 50\nEVs: 2 HP / 32 SpA / 32 Spe\nTimid Nature\n- Muddy Water\n- Draco Meteor\n- Icy Wind\n- Soak");venom[3]=parse("Raichu @ Raichunite X\nAbility: Lightning Rod\nLevel: 50\nEVs: 2 HP / 32 Atk / 32 Spe\nJolly Nature\n- Volt Tackle\n- Volt Switch\n- Feint\n- Fake Out");venom[4]=parse("Glimmora @ Focus Sash\nAbility: Toxic Debris\nLevel: 50\nEVs: 2 HP / 32 SpA / 32 Spe\nModest Nature\n- Power Gem\n- Sludge Bomb\n- Mortal Spin\n- Spiky Shield");

const chimera=importTeam(fs.readFileSync('../research/md/preview-audit/chimera.txt','utf8'));
const rosters=[{id:'commander',sets},{id:'venom',sets:venom},{id:'chimera',sets:chimera}];
for(const t of rosters)assert(validateTeam(t.sets).ok,JSON.stringify(validateTeam(t.sets)));
const chosenFoes=new Set(screen.filter(f=>f.id!==wolfe.id).slice().sort((a,b)=>hash32('preview-rollout-v1|'+a.id)-hash32('preview-rollout-v1|'+b.id)).slice(0,12).map(x=>x.id));chosenFoes.add(wolfe.id);
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
const publicSheet=t=>t.map(s=>({...s,evs:{...zero}}));
const natures=new Map(dex.data.natures.map(n=>[n.id,n]));
const assume=t=>publicSheet(t).map(s=>({...s,evs:ruleSpread(dex,s.species,s,natures.get(toID(s.nature)))}));
const encode=a=>'team '+a.map(i=>i+1).join('');
const options=[];
for(let a=0;a<6;a++)for(let b=a+1;b<6;b++)for(let c=0;c<6;c++)for(let d=c+1;d<6;d++)if(new Set([a,b,c,d]).size===4)options.push([a,b,c,d]);
assert.equal(options.length,90);
const roll=(seed)=>hash32(seed)>>>0;
const u=seed=>roll(seed)/4294967296;
function analysis(fn,my,opp,side,seed){return fn(dex,{side,myTeam:my,oppTeam:publicSheet(opp)},u(seed+'|preview|'+side));}
function game(my,opp,swap,seed,choice,foeChoice){
 const side=swap?'p2':'p1',agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,roll(seed+'|'+s),undefined));
 agents[swap?1:0].player.preview=()=>encode(choice);
 if(foeChoice)agents[swap?0:1].player.preview=()=>encode(foeChoice);
 const x=playBattle({p1:swap?opp:my,p2:swap?my:opp,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:false});
 assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid '+seed);
 const p=x[side];return {win:x.winner===side?1:x.winner?0:.5,brought:p.brought,lead:p.leads,megaTurn:p.stats.megaTurn,turns:x.turns};
}
const shard=Number(process.env.SHARD||0),shards=Number(process.env.SHARDS||1),out='../reports/preview-audit/';
fs.mkdirSync(out,{recursive:true});const fd=fs.openSync(out+'rows-'+shard+'.jsonl','w');let evaluations=0,rollouts=0;
function row(o){fs.writeSync(fd,JSON.stringify(o)+'\n');}
for(const [i,foe] of screen.entries()){
 if(i%shards!==shard)continue;
 for(const t of rosters){
  let ranking=null;
  // Select using only public opponent sets and guessed stat points. No use of actual evaluation outcomes.
  if(chosenFoes.has(foe.id)){
   const guessed=assume(foe.sets);
   const train=[false,true].map(swap=>{const seed='preview-train-v1|'+foe.id+'|'+Number(swap);return {swap,seed,oppChoice:analysis(original,guessed,t.sets,swap?'p1':'p2',seed).chosen};});
   ranking=options.map(order=>{
    const wins=train.map(q=>game(t.sets,guessed,q.swap,q.seed,order,q.oppChoice).win);rollouts+=wins.length;
    return {order,wins,score:wins.reduce((a,b)=>a+b,0)/wins.length};
   });
   // Tie-break by outcome-independent hash, never by actual result or a preferred species.
   ranking.sort((a,b)=>b.score-a.score||roll('tie|'+foe.id+'|'+a.order.join(''))-roll('tie|'+foe.id+'|'+b.order.join('')));
   row({kind:'rollout',roster:t.id,foe:foe.id,ranking,trainingGames:180});
  }
  for(const swap of [false,true]){
   const side=swap?'p2':'p1',seed='preview-eval-v1|'+foe.id+'|'+Number(swap);
   const plans=[['original',original],['no-lead-bonus',noLead],['no-commander-bonus',noBonus]].map(([id,fn])=>({id,...analysis(fn,t.sets,foe.sets,side,seed)}));
   for(const p of plans){
    const result=game(t.sets,foe.sets,swap,seed,p.chosen);evaluations++;
    row({kind:'evaluation',roster:t.id,foe:foe.id,side,policy:p.id,chosen:p.chosen,leadScores:p.leadScores,value:p.value,rolloutSubset:!!ranking,...result});
   }
   if(ranking){
    // Independent real-spread evaluation against the same opponent policy and same seed.
    const choice=ranking[0].order,result=game(t.sets,foe.sets,swap,seed,choice);evaluations++;
    row({kind:'evaluation',roster:t.id,foe:foe.id,side,policy:'public-rollout',chosen:choice,rolloutSubset:true,...result});
   }
  }
 }
 console.log(JSON.stringify({shard,foe:foe.id,evaluations,rollouts}));
}
fs.closeSync(fd);
if(shard===0)fs.writeFileSync(out+'manifest.json',JSON.stringify({rosters:rosters.map(t=>t.id),foes:screen.map(f=>f.id),rolloutFoes:[...chosenFoes],options:90,scope:'isolated preview audit; frozen turn policy; public-sheet assumed-SP rollout selection; separate actual-SP seeds for evaluation; no promotion'},null,2));
