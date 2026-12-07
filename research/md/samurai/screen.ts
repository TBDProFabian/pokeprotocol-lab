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
const sets=importTeam(fs.readFileSync('../research/md/samurai/baseline.txt','utf8'));
assert(validateTeam(sets).ok,JSON.stringify(validateTeam(sets).problems));
const field=read('prior-field/validated.json');
const wolfe=read('observations/md/2026-12-06-wolfe-battleroom-nejcp4rntu.json');
const foes=[...field,wolfe];
const groups=new Map();for(const t of field){const e=t.id.split('/')[0];const a=groups.get(e)||[];a.push(t);groups.set(e,a);}
const screen=[...groups.values()].flatMap(a=>a.sort((x,y)=>hash32('samurai-v1|'+x.id)-hash32('samurai-v1|'+y.id)).slice(0,2));screen.push(wolfe);
const clone=(id,fn)=>{const t=structuredClone(sets);fn(t);return {id,sets:t};};
const builds=[{id:'original-rain-semiroom',sets},
clone('close-combat',t=>t[0].moves[2]='Close Combat'),
clone('wide-guard',t=>t[0].moves[2]='Wide Guard'),
clone('bulky-golisopod',t=>{t[0].evs={hp:32,atk:16,def:0,spa:0,spd:18,spe:0};}),
clone('dual-mega-latios',t=>{t[1].item='Latiosite';t[1].moves[3]='Protect';}),
clone('life-orb-latios',t=>{t[1].item='Life Orb';t[1].moves[3]='Protect';}),
clone('tailwind-latios',t=>{t[1].item='Life Orb';t[1].moves=['Luster Purge','Draco Meteor','Tailwind','Protect'];}),
clone('pelipper-protect',t=>{t[2].moves[3]='Protect';}),
clone('sinistcha-room',t=>{t[3]=importTeam('Sinistcha @ Sitrus Berry\nAbility: Hospitality\nLevel: 50\nEVs: 32 HP / 24 Def / 10 SpD\nRelaxed Nature\n- Matcha Gotcha\n- Rage Powder\n- Trick Room\n- Life Dew')[0];}),
clone('incineroar-over-pelipper',t=>{t[2]=importTeam('Incineroar @ Sitrus Berry\nAbility: Intimidate\nLevel: 50\nEVs: 32 HP / 16 Def / 18 SpD\nCareful Nature\n- Fake Out\n- Flare Blitz\n- Parting Shot\n- Snarl')[0];})];
for(const t of builds){const v=validateTeam(t.sets);assert(v.ok,t.id+': '+JSON.stringify(v.problems));}
const out='../reports/samurai/';fs.mkdirSync(out,{recursive:true});
const shard=Number(process.env.SHARD||0),shards=Number(process.env.SHARDS||1);
const stream=fs.openSync(out+'rows-'+shard+'.jsonl','w');
let games=0;
for(const [i,foe] of screen.entries()){
 if(i%shards!==shard)continue;
 for(const t of builds)for(const swap of [false,true]){
  const side=swap?'p2':'p1',seed='samurai-v1|'+foe.id;
  const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s),undefined));
  const x=playBattle({p1:swap?foe.sets:t.sets,p2:swap?t.sets:foe.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:foe.id===wolfe.id});
  const p=x[side];assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid '+seed+' '+t.id);
  fs.writeSync(stream,JSON.stringify({candidate:t.id,foe:foe.id,side,seed,win:x.winner===side?1:x.winner?0:.5,brought:p.brought,lead:p.leads,megaTurn:p.stats.megaTurn,turns:x.turns})+'\n');games++;
  if(foe.id===wolfe.id)fs.writeFileSync(out+t.id+'-'+side+'.json',JSON.stringify(x));
 }
}
fs.closeSync(stream);
if(shard===0)fs.writeFileSync(out+'candidates.json',JSON.stringify({builds,foes:screen.map(t=>t.id),scope:'side experiment, no CE or Discovery promotion'},null,2));
console.log({games,shard});
