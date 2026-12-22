// Public sheet capabilities only. A potential Mega route is not an observed evolution.
import {createHash} from 'node:crypto';
import dex from '../../data/md/dex.json' with {type:'json'};
import {fingerprint} from '../../arena/roster.mjs';

export const schema='md-archetype-v1';
export const plans=['room','wind','reduction','other'];
const id=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const index=rows=>new Map(rows.map(x=>[x.id,x]));
const species=index(dex.species),items=index(dex.items),moves=index(dex.moves);
if(dex.meta.format!=='gen9championsvgc2026regmd')throw Error('unexpected dex');
const has=(set,...keys)=>keys.some(k=>set.has(k));

export function classify(sheet){
 const key=fingerprint(sheet);
 if(!key)return null;
 const mons=sheet.map(set=>{
  const base=species.get(id(set.species)),item=id(set.item);
  const mega=items.get(item)?.megaStone?.[base.name];
  const route=mega?species.get(id(mega)):null;
  const ability=id(set.ability),kit=new Set(set.moves.map(id));
  const potential=route?Object.values(route.abilities).map(id):[];
  const pivot=has(kit,'uturn','voltswitch','flipturn','partingshot','batonpass','shedtail');
  const escape=base.types.includes('Ghost')||ability==='shadowtag'||item==='shedshell';
  return {base,ability,kit,potential,pivot,escape,soundproof:ability==='soundproof'};
 });
 const kits=new Set(mons.flatMap(m=>[...m.kit]));
 const abilities=new Set(mons.map(m=>m.ability));
 const routes=new Set(mons.flatMap(m=>m.potential));
 const room=kits.has('trickroom'),wind=kits.has('tailwind');
 const reduction=has(kits,'icywind','electroweb','thunderwave','bulldoze','scaryface');
 const plan=room?'room':wind?'wind':reduction?'reduction':'other';
 const tags=new Set();
 function tag(label,condition){if(condition)tags.add(label);}
 tag('trick-room',room);
 tag('tailwind',wind);
 tag('dual-speed',room&&wind);
 tag('speed-drop',reduction);
 tag('fast-offense',mons.filter(m=>m.base.baseStats.spe>=100).length>=3);
 tag('slow-core',mons.filter(m=>m.base.baseStats.spe<=60).length>=3);
 for(const [weather,ability,move] of [['sun','drought','sunnyday'],['rain','drizzle','raindance'],
  ['sand','sandstream','sandstorm'],['snow','snowwarning','snowscape']]){
  tag(weather,abilities.has(ability)||kits.has(move));
  tag('mega-'+weather,routes.has(ability));
 }
 tag('commander',abilities.has('commander')&&mons.some(m=>m.base.id==='dondozo'));
 const reset=has(kits,'haze','clearsmog');
 tag('stat-reset',reset);
 tag('unaware',abilities.has('unaware'));
 tag('phazing',has(kits,'whirlwind','roar','dragontail'));
 tag('boost-copy',has(kits,'psychup','topsyturvy'));
 tag('trapping',abilities.has('shadowtag'));
 tag('mega-trapping',routes.has('shadowtag'));
 tag('perish-song',kits.has('perishsong'));
 tag('perish-trap',kits.has('perishsong')&&has(new Set([...abilities,...routes]),'shadowtag'));
 tag('fake-out',kits.has('fakeout'));
 tag('redirection',has(kits,'followme','ragepowder'));
 tag('disruption',has(kits,'taunt','encore','disable','imprison'));
 tag('intimidate',abilities.has('intimidate'));
 tag('stat-drop-punish',has(abilities,'competitive','defiant'));
 tag('priority-block',has(abilities,'armortail','dazzling','queenlymajesty','psychicsurge'));
 tag('terrain',has(abilities,'grassysurge','electricsurge','psychicsurge','mistysurge'));
 tag('setup',has(kits,'clangoroussoul','dragondance','swordsdance','nastyplot','calmmind','shellsmash'));
 tag('spread-pressure',[...kits].some(k=>moves.get(k)?.spread));
 tag('offensive-priority',[...kits].some(k=>moves.get(k)?.priority>0&&moves.get(k)?.category!=='Status'));
 // Count each set once. Pivots need to resolve; Soundproof blocks song, not trapping.
 const count=predicate=>mons.filter(predicate).length;
 const resistant=count(m=>m.pivot||m.escape||m.soundproof);
 const trapping={escape:count(m=>m.escape),pivots:count(m=>m.pivot),soundproof:count(m=>m.soundproof),
  potentialTargets:6-resistant};
 tag('perish-opportunity',trapping.potentialTargets>=4);
 const baseKey=createHash('sha256').update(JSON.stringify(mons.map(m=>m.base.baseSpecies).sort())).digest('hex');
 return {schema,key,baseKey,plan,tags:[...tags].sort(),trapping,
  difficult:{reset,commanderCheck:reset||abilities.has('unaware'),trickRoom:room,trapResistance:resistant>=3}};
}
