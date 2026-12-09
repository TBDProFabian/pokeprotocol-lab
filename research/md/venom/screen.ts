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
const foes=[...field,wolfe];
const groups=new Map();for(const t of field){const e=t.id.split('/')[0];const a=groups.get(e)||[];a.push(t);groups.set(e,a);}
const screen=[...groups.values()].flatMap(a=>a.sort((x,y)=>hash32('venom-v1|'+x.id)-hash32('venom-v1|'+y.id)).slice(0,2));screen.push(wolfe);
const clone=(id,fn)=>{const t=structuredClone(sets);fn(t);return {id,sets:t};};
const parse=x=>importTeam(x)[0];
const venom=structuredClone(sets);venom[0]=parse("Dondozo @ Leftovers\nAbility: Unaware\nLevel: 50\nEVs: 32 HP / 32 Atk / 2 SpD\nAdamant Nature\n- Wave Crash\n- Earthquake\n- Order Up\n- Protect");venom[1]=parse("Tatsugiri @ Choice Scarf\nAbility: Commander\nLevel: 50\nEVs: 2 HP / 32 SpA / 32 Spe\nTimid Nature\n- Muddy Water\n- Draco Meteor\n- Icy Wind\n- Soak");venom[3]=parse("Raichu @ Raichunite X\nAbility: Lightning Rod\nLevel: 50\nEVs: 2 HP / 32 Atk / 32 Spe\nJolly Nature\n- Volt Tackle\n- Volt Switch\n- Feint\n- Fake Out");venom[4]=parse("Glimmora @ Focus Sash\nAbility: Toxic Debris\nLevel: 50\nEVs: 2 HP / 32 SpA / 32 Spe\nModest Nature\n- Power Gem\n- Sludge Bomb\n- Mortal Spin\n- Spiky Shield");
const v=(id,fn)=>{const t=structuredClone(venom);fn(t);return {id,sets:t};};
const builds=[{id:'commander-control',sets},{id:'reference-four-rilla-gliscor',sets:venom},
v('bulldoze',t=>t[0].moves[1]='Bulldoze'),
v('stomping-tantrum',t=>t[0].moves[1]='Stomping Tantrum'),
v('bulky-dozo',t=>{t[0].nature='Careful';t[0].evs={hp:32,atk:2,def:0,spa:0,spd:32,spe:0};}),
v('corviknight-over-rilla',t=>t[2]=parse("Corviknight @ Sitrus Berry\nAbility: Mirror Armor\nLevel: 50\nEVs: 32 HP / 16 Def / 18 SpD\nCareful Nature\n- Brave Bird\n- Body Press\n- Roost\n- Tailwind")),
v('aegislash-over-rilla',t=>t[2]=parse("Aegislash @ Weakness Policy\nAbility: Stance Change\nLevel: 50\nEVs: 32 HP / 32 SpA / 2 SpD\nQuiet Nature\n- King's Shield\n- Shadow Ball\n- Flash Cannon\n- Wide Guard")),
v('incin-over-rilla',t=>t[2]=structuredClone(sets[3])),
v('electroweb-raichu',t=>t[3].moves[2]='Electroweb'),
v('tatsu-dragon-pulse',t=>t[1].moves[3]='Dragon Pulse')];
for(const t of builds){const v=validateTeam(t.sets);assert(v.ok,t.id+': '+JSON.stringify(v.problems));}
const out='../reports/venom/';fs.mkdirSync(out,{recursive:true});
const shard=Number(process.env.SHARD||0),shards=Number(process.env.SHARDS||1);
const stream=fs.openSync(out+'rows-'+shard+'.jsonl','w');
let games=0;
for(const [i,foe] of screen.entries()){
 if(i%shards!==shard)continue;
 for(const t of builds)for(const swap of [false,true]){
  const side=swap?'p2':'p1',seed='venom-v1|'+foe.id;
  const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s),undefined));
  const x=playBattle({p1:swap?foe.sets:t.sets,p2:swap?t.sets:foe.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:foe.id===wolfe.id});
  const p=x[side];assert(x.endedBy!=='turncap'&&x.p1.stats.invalid+x.p2.stats.invalid===0,'invalid '+seed+' '+t.id);
  fs.writeSync(stream,JSON.stringify({candidate:t.id,foe:foe.id,side,seed,win:x.winner===side?1:x.winner?0:.5,brought:p.brought,lead:p.leads,megaTurn:p.stats.megaTurn,turns:x.turns})+'\n');games++;
  if(foe.id===wolfe.id)fs.writeFileSync(out+t.id+'-'+side+'.json',JSON.stringify(x));
 }
}
fs.closeSync(stream);
if(shard===0)fs.writeFileSync(out+'candidates.json',JSON.stringify({builds,foes:screen.map(t=>t.id),scope:'Venom core hypotheses; inferred SP and two partners; no arena roster promotion'},null,2));
console.log({games,shard});
