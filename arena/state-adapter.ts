// Offline protocol adapter, deliberately not a live client.
// Only own request data and public battle messages are inputs.
import {fingerprint} from '../../arena/roster.mjs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {FORMAT_ID} from '../src/engine/pins.ts';
import {unpackTeam} from '../src/engine/sets.ts';
import {jointActions,encodeJoint} from '../src/engine/policy/actions.ts';
const id=(x:any)=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const spec=(s:string)=>s.split(',')[0].trim();
const sideOf=(s:string)=>s.slice(0,2);
const pos=(s:string)=>s[2]==='a'?0:s[2]==='b'?1:-1;
const nick=(s:string)=>s.slice(s.indexOf(':')+1).trim();
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
const boosts=()=>({atk:0,def:0,spa:0,spd:0,spe:0,accuracy:0,evasion:0});
const dex=()=>PS.Dex.forFormat(FORMAT_ID);
const protect=new Set(['protect','detect','spikyshield','banefulbunker','kingsshield','obstruct','burningbulwark','silktrap']);
const transient=new Set(['protect','detect','flinch','helpinghand','followme','ragepowder','wideguard','quickguard','endure']);
const unsupported=new Set(['replace','-transform','-sethp','-copyboost','-swapboost','-invertboost','-clearpositiveboost','-swapsideconditions','swap']);
const effect=(s:string)=>id(String(s||'').replace(/^(move|ability|item):\s*/i,''));
function hp(s:string){const [value,status='']=s.split(' ');const [a,b]=value.split('/').map(Number);return {hp:a,maxhp:b||undefined,hpPct:status==='fnt'||a===0?0:b?Math.ceil(a/b*100):a,status:status==='fnt'?'':status,fainted:status==='fnt'||a===0};}
function mon(key:string,sp:string,set:any,slot:number){
 const d=dex().species.get(sp);assert(d.exists,'Unknown species '+sp);
 return {key,slot,species:d.name,baseSpecies:d.baseSpecies||d.name,set,evsKnown:false,types:[...d.types],hpPct:100,status:'',boosts:boosts(),volatiles:[] as string[],item:id(set.item),ability:id(set.ability),fainted:false,active:false,position:-1,activeTurns:0,moveActions:0,lastMove:'',protectStreak:0,isMega:!!d.isMega,canMega:false,moves:set.moves.map((m:string)=>({id:id(m),pp:-1,maxpp:-1,disabled:false,target:''}))};
}
export const PUBLIC_DECISION_SCHEMA='pokeprotocol.public-decision.v1';
const weatherExtender:Record<string,string>={raindance:'damprock',sunnyday:'heatrock',sandstorm:'smoothrock',snow:'icyrock',snowscape:'icyrock',hail:'icyrock'};
const screens=new Set(['reflect','lightscreen','auroraveil']);
type EffectWindow={start:number,min:number,max:number|null};
type BattleObservation={turn:number,side:'p1'|'p2',position:number,species:string,event:'switch'|'drag'|'move'|'commander',move?:string};
const MAX_OBSERVATIONS=512;

export class Room {
 ownSide=''; turn=0; ended=false; seen=new Map<string,any>(); sheets=new Map<string,any[]>();
 conditions:Record<string,Record<string,number>>={p1:{},p2:{}};
 field={weather:'',weatherTurns:0,terrain:'',terrainTurns:0,trickRoom:0,gravity:0};
 private durationWindows=new Map<string,EffectWindow>();
 private unhandledTags=new Set<string>();
 private observed:BattleObservation[]=[];
 private observationTruncated=false;
 private previewObserved=false;
 private observe(m:any,tag:BattleObservation['event'],move?:string){
  const side=sideOf(m.key);
  if((side!=='p1'&&side!=='p2')||m.position<0||m.position>1)return;
  if(this.observed.length>=MAX_OBSERVATIONS){this.observationTruncated=true;return;}
  this.observed.push({turn:this.turn,side,position:m.position,species:m.species,event:tag,...(move?{move}:{})});
 }
 // No names, requests, hidden stats, raw protocol lines or private bench data.
 // A reconnect may reconstruct only part of a battle; never label it complete
 // simply because a terminal arrived.
 publicBattleObservation(){
  const foe=this.ownSide==='p1'?'p2':this.ownSide==='p2'?'p1':null;
  const rosterFingerprint=foe?fingerprint(this.sheets.get(foe)):undefined;
  return {schema:'pokeprotocol.public-battle-observation.v1',ownSide:this.ownSide||null,
   ...(rosterFingerprint?{rosterFingerprint}:{}),
   previewObserved:this.previewObserved,truncated:this.observationTruncated,
   turns:this.turn,
   openings:Object.fromEntries(['p1','p2'].map(side=>[side,[0,1].flatMap(position=>{const first=this.observed.find(e=>e.side===side&&e.event==='switch'&&e.turn===0&&e.position===position);return first?[{position,species:first.species}]:[];})])),
   events:this.observed.map(e=>({...e}))};
 }
 issues=new Set<string>(); answered=new Set<number>(); pending:any=null;
 room:string; ownTeam:any[]; assume:any; player:any; private verifyOwnSheet:boolean;
 constructor(room:string,ownTeam:any[],assume:any,player:any,verifyOwnSheet=false){this.room=room;this.ownTeam=ownTeam;this.assume=assume;this.player=player;this.verifyOwnSheet=verifyOwnSheet;}
 private get(ref:string){return this.seen.get(sideOf(ref)+':'+nick(ref));}
 private setWindow(key:string,min:number,max:number|null){
  this.durationWindows.set(key,{start:Math.max(1,this.turn),min,max});
 }
 private weatherWindow(weather:string,args:string[]){
  const extender=weatherExtender[weather];
  if(!extender){this.setWindow('field:weather',0,null);return;}
  const source=args.find(arg=>arg.startsWith('[of] '));
  const mon=source?this.get(source.slice(5)):null;
  if(mon){const duration=mon.item===extender?8:5;this.setWindow('field:weather',duration,duration);}
  else this.setWindow('field:weather',5,8);
 }
 publicDecision(){
  const durations=Object.fromEntries([...this.durationWindows].map(([effect,window])=>{
   const elapsed=Math.max(0,this.turn-window.start);
   return [effect,{min:Math.max(0,window.min-elapsed),max:window.max===null?null:Math.max(0,window.max-elapsed)}];
  }));
  return {
   schema:PUBLIC_DECISION_SCHEMA,turn:this.turn,requestId:this.pending?.rqid??null,
   field:{weather:this.field.weather||null,terrain:this.field.terrain||null},durations,
   // Only protocol-visible identity and public state, with exact stats and bench state omitted.
   visible:[...this.seen.values()].map(m=>({side:sideOf(m.key),species:m.species,position:m.position,
    active:m.active,fainted:m.fainted,item:m.item||null,hpPct:m.hpPct,status:m.status||null})),
   unhandledTags:[...this.unhandledTags].sort(),unsupportedEffects:[...this.issues].sort(),
   choiceSubmission:this.answered.has(this.pending?.rqid)?'queued-locally':'none',
   serverAcknowledgement:'unknown',
  };
 }

 private applyHp(m:any,s:string){if(!m)return;const h=hp(s);m.hpPct=h.hpPct;m.status=h.status;m.fainted=h.fainted;}
 ingest(line:string){
  if(!line.startsWith('|'))return;
  const [,tag,...a]=line.split('|');
  if(unsupported.has(tag)){this.issues.add(tag);this.unhandledTags.add(tag);return;}
  if(tag==='showteam'){
   const sheet=unpackTeam(a.slice(1).join('|'));assert.equal(sheet.length,6);
   this.sheets.set(a[0],sheet.map(s=>({...s,evs:{...zero}})));return;
  }
  if(tag==='request'){this.pending=a[0]&&a[0]!=='null'?JSON.parse(a.join('|')):null;return;}
  if(tag==='win'||tag==='tie'){this.ended=true;this.pending=null;return;}
  if(tag==='error'){this.issues.add('server-error');return;}
  if(tag==='turn'){
   const t=Number(a[0]),delta=Math.max(0,t-this.turn);this.turn=t;
   for(const c of Object.values(this.conditions))for(const k of Object.keys(c))if(c[k]>0)c[k]=Math.max(0,c[k]-delta);
   for(const k of ['weatherTurns','terrainTurns','trickRoom','gravity'] as const)this.field[k]=Math.max(0,this.field[k]-delta);
   for(const m of this.seen.values()){if(m.active)m.activeTurns+=delta;m.volatiles=m.volatiles.filter((v:string)=>!transient.has(v));}
   return;
  }
  if(tag==='switch'||tag==='drag'){
   const sid=sideOf(a[0]),p=pos(a[0]),key=sid+':'+nick(a[0]),sp=spec(a[1]);
   assert(p>=0,'Bad active position');
   for(const m of this.seen.values())if(m.key.startsWith(sid+':')&&m.position===p){m.active=false;m.position=-1;m.boosts=boosts();m.volatiles=[];}
   let m=this.seen.get(key);
   if(!m){
    const sheet=this.sheets.get(sid);assert(sheet,'Missing sheet for switch');
    const set=sheet.find(s=>id(s.name||s.species)===id(nick(a[0])))||sheet.find(s=>id(s.species)===id(sp));
    assert(set,'Switch cannot be matched to OTS');
    m=mon(key,sp,set,[...this.seen.values()].filter(x=>x.key.startsWith(sid+':')).length);
    this.seen.set(key,m);
   }
   m.active=true;m.position=p;m.activeTurns=0;m.moveActions=0;m.lastMove='';m.protectStreak=0;this.applyHp(m,a[2]);this.observe(m,tag);return;
  }
  const m=this.get(a[0]||'');
  if(tag==='-damage'||tag==='-heal'||tag==='-status'||tag==='-curestatus'||tag==='faint'){
   if(m){if(tag==='-damage'||tag==='-heal')this.applyHp(m,a[1]);else if(tag==='-status')m.status=a[1];else if(tag==='-curestatus')m.status='';else{m.fainted=true;m.hpPct=0;}}return;
  }
  if(tag==='move'&&m){m.moveActions++;m.lastMove=id(a[1]);if(!protect.has(m.lastMove))m.protectStreak=0;
   const move=dex().moves.get(m.lastMove);if(move.exists)this.observe(m,'move',move.id);return;}
  if(tag==='-activate'&&m&&effect(a[1])==='commander')this.observe(m,'commander');
  if(tag==='-start'&&m&&effect(a[1])==='commander')this.observe(m,'commander');
  if(tag==='-boost'||tag==='-unboost'||tag==='-setboost'){if(m){const k=a[1],v=Number(a[2]);m.boosts[k]=tag==='-setboost'?v:Math.max(-6,Math.min(6,(m.boosts[k]||0)+(tag==='-boost'?v:-v)));}return;}
  if(tag==='-clearnegativeboost'){
   // Clear only negative stages on the identified Pokemon; positive stages survive.
   // A missing or inconsistent target cannot safely be ignored.
   if(!m||!m.active||m.fainted||m.position!==pos(a[0])){this.issues.add('invalid-clearnegativeboost-target');return;}
   for(const k of Object.keys(boosts()))m.boosts[k]=Math.max(0,m.boosts[k]);
   return;
  }
  if(tag==='-clearboost'&&m){m.boosts=boosts();return;}
  if(tag==='-clearallboost'){for(const x of this.seen.values())x.boosts=boosts();return;}
  if(tag==='-ability'&&m){m.ability=effect(a[1]);return;}
  if(tag==='-item'&&m){m.item=effect(a[1]);return;}
  if(tag==='-enditem'&&m){m.item='';return;}
  if((tag==='detailschange'||tag==='-formechange')&&m){
   const d=dex().species.get(spec(a[1]));assert(d.exists);
   m.species=d.name;m.types=[...d.types];m.isMega=!!d.isMega;
   if(d.isMega){m.ability=id(d.abilities[0]);m.item='';}return;
  }
  if(tag==='-start'||tag==='-end'||tag==='-singleturn'){
   if(m){const v=effect(a[1]);if(v==='typechange'||v==='typeadd'){this.issues.add(v);return;}
    m.volatiles=m.volatiles.filter((x:string)=>x!==v);if(tag!=='-end')m.volatiles.push(v);
    if(tag==='-singleturn'&&protect.has(v))m.protectStreak++;
   }return;
  }
  if(tag==='-sidestart'||tag==='-sideend'){
   const sid=sideOf(a[0]),k=effect(a[1]),key=sid+':'+k;
   if(this.conditions[sid]){
    if(tag==='-sideend'){delete this.conditions[sid][k];this.durationWindows.delete(key);}
    else {
     this.conditions[sid][k]=k==='tailwind'?4:screens.has(k)?5:0;
     if(k==='tailwind')this.setWindow(key,4,4);
     else if(screens.has(k))this.setWindow(key,5,8);
     else this.setWindow(key,0,null);
    }
   }
   return;
  }
  if(tag==='-weather'){
   if(a.includes('[upkeep]'))return;
   this.field.weather=id(a[0])==='none'?'':id(a[0]);
   this.field.weatherTurns=this.field.weather?5:0;
   if(this.field.weather)this.weatherWindow(this.field.weather,a);
   else this.durationWindows.delete('field:weather');
   return;
  }
  if(tag==='-fieldstart'||tag==='-fieldend'){
   const k=effect(a[0]),v=tag==='-fieldend'?0:5;
   if(k==='trickroom')this.field.trickRoom=v;else if(k==='gravity')this.field.gravity=v;else if(k.endsWith('terrain')){this.field.terrain=v?k:'';this.field.terrainTurns=v;}
   const key=k.endsWith('terrain')?'field:terrain':'field:'+k;
   if(!v)this.durationWindows.delete(key);
   else if(k==='trickroom'||k==='gravity')this.setWindow(key,5,5);
   else if(k.endsWith('terrain'))this.setWindow(key,5,8);
   else this.setWindow(key,0,null);
   return;
  }
  if(tag.startsWith('-'))this.unhandledTags.add(tag);
 }
 decide(){
  const req=this.pending;if(!req||req.wait||this.ended||this.answered.has(req.rqid))return null;
  assert(Number.isInteger(req.rqid),'Missing request ID');assert(!this.issues.size,'Unsupported transition: '+[...this.issues].join(','));
  const sid=req.side.id;assert(['p1','p2'].includes(sid));this.ownSide=sid;
  const foe=sid==='p1'?'p2':'p1',sheet=this.sheets.get(foe);assert(sheet?.length===6,'Complete OTS required');
  let choice:string;
  if(req.teamPreview){
   this.previewObserved=true;
   if(this.verifyOwnSheet){
    const ownSheet=this.sheets.get(sid);assert(ownSheet?.length===6&&this.ownTeam.length===6,'Complete own OTS required');
    const identity=s=>JSON.stringify([id(s.species),id(s.item),id(s.ability),s.moves.map(id)]);
    assert.deepEqual(ownSheet.map(identity),this.ownTeam.map(identity),'Own OTS differs from uploaded fixture');
    assert.equal(req.side.pokemon.length,6,'Preview roster must contain six');
    assert.deepEqual(req.side.pokemon.map(p=>id(spec(p.details))),this.ownTeam.map(s=>id(s.species)),'Own preview order differs from uploaded fixture');
   }
   choice=this.player.preview({side:sid,myTeam:this.ownTeam,oppTeam:sheet});assert(/^team [1-6]{4}$/.test(choice)&&new Set(choice.slice(5)).size===4);}
  else {
   const own=req.side.pokemon.map((p:any,i:number)=>{
    const old=this.get(p.ident),current=spec(p.details);
    // Live OTS can use a nickname shared by several forms (e.g. Tatsugiri).
    // Bind a publicly observed form change to its original, exact OTS set,
    // never to another member merely sharing a species family.
    if(old)assert(id(old.species)===id(current),'Own request not matched to team');
    const registered=old?old.set.species:current;
    const s=this.ownTeam.find(s=>id(s.species)===id(registered));
    assert(s,'Own request not matched to team');
    const m=mon(sid+':'+nick(p.ident),current,s,i);
    const h=hp(p.condition),position=p.active?i:-1;
    assert(!p.active||position<2,'Active order differs from native request');
    if(p.active&&!h.fainted)assert(old?.active&&old.position===position,'Active position not confirmed');
    const a=p.active?req.active?.[position]:null;
    return {...m,...old,slot:i,set:s,evsKnown:true,...h,stats:{hp:h.maxhp||old?.maxhp,...p.stats},item:id(p.item),ability:id(p.ability||p.baseAbility||s.ability),active:p.active,position,canMega:!!a?.canMegaEvo,moves:a?.moves||m.moves};
   });
   const opponents=[...this.seen.values()].filter(m=>m.key.startsWith(foe+':')).map(m=>({...m,set:{...m.set,evs:this.assume?this.assume(m.set.species,m.set):{...zero}},evsKnown:false}));
   assert(opponents.length>=1&&opponents.length<=4,'Missing or ambiguous opponent state');
   const view:any={turn:this.turn,side:sid,gameType:'doubles',request:req,field:{...this.field},me:{id:sid,mons:own,preview:this.ownTeam,unrevealed:0,aliveCount:own.filter((m:any)=>!m.fainted).length,megaUsed:own.some((m:any)=>m.isMega),conditions:this.conditions[sid]},opp:{id:foe,mons:opponents,preview:sheet,unrevealed:4-opponents.length,aliveCount:4-opponents.filter(m=>m.fainted).length,megaUsed:opponents.some(m=>m.isMega),conditions:this.conditions[foe]}};
   choice=this.player.choose(view);
   // Native forced-switch rules permit one pass when two slots need replacements but only
   // one living bench Pokemon remains. The generic joint enumerator omits that combination.
   if(req.forceSwitch&&!req.side.pokemon.some((p:any)=>p.reviving)){
    const slots=req.forceSwitch,parts=choice.split(',').map(s=>s.trim());
    const bench=new Set<number>(req.side.pokemon.flatMap((p:any,i:number)=>!p.active&&!p.condition.endsWith(' fnt')?[i+1]:[]));
    assert(parts.length===slots.length,'Forced-switch slot count mismatch');
    const used=new Set<number>();
    for(let i=0;i<slots.length;i++){
     const part=parts[i];if(part==='pass')continue;
     const match=/^switch ([1-6])$/.exec(part);
     assert(slots[i]&&match,'Invalid forced-switch action');
     const target=Number(match[1]);assert(bench.has(target)&&!used.has(target),'Invalid or duplicate replacement');
     used.add(target);
    }
    assert.equal(used.size,Math.min(slots.filter(Boolean).length,bench.size),'Wrong number of mandatory replacements');
   }else assert(jointActions(view).some(a=>encodeJoint(a)===choice),'Policy choice outside enumerated legal choices');
  }
  this.answered.add(req.rqid);
  return this.room+'|/choose '+choice+'|'+req.rqid;
 }
}
export class Router {
 rooms=new Map<string,Room>();
 lastTerminalObservation:ReturnType<Room['publicBattleObservation']>|null=null;
 make:(room:string)=>Room;
 constructor(make:(room:string)=>Room){this.make=make;}
 feed(frame:string){
  this.lastTerminalObservation=null;
  const lines=frame.split('\n');const header=lines.shift()||'';
  if(!/^>battle-gen9championsvgc2026regmdots-[\w-]+$/.test(header))return [];
  const name=header.slice(1);
  if(lines.includes('|init|battle')||!this.rooms.has(name))this.rooms.set(name,this.make(name));
  const room=this.rooms.get(name)!;
  for(const line of lines)room.ingest(line);
  const result=room.decide();
  if(room.ended){this.lastTerminalObservation=room.publicBattleObservation();this.rooms.delete(name);}
  return result?[result]:[];
 }
}
