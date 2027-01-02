// Research only. No battle state, seed, selected opponent slots or result inputs.
import assert from 'node:assert/strict';
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const move=(s,m)=>s.moves.some(x=>id(x)===m);
const ability=(s,a)=>id(s.ability)===a;
const slow=s=>['brave','quiet','relaxed','sassy'].includes(id(s.nature));
export function plan(team,publicSix,four){
 const valid=a=>a.length===4&&new Set(a).size===4&&a.every(i=>Number.isInteger(i)&&i>=1&&i<=6);
 assert(team.length===6&&publicSix.length===6&&valid(four));
 const at=i=>team[i-1],lead=four.slice(0,2);
 const decide=(strategy,reason,next=four)=>{
  assert(valid(next));
  return {strategy,reason,original:[...four],next:[...next],changed:next.some((x,i)=>x!==four[i])};
 };
 function promote(i,slot){
  const next=[...four];
  const j=next.indexOf(i);
  if(j>=2)next[j]=next[slot];
  else {assert(j<0);next[3]=next[slot];}
  next[slot]=i;
  return next;
 }
 const setters=[1,2,3,4,5,6].filter(i=>move(at(i),'trickroom'));
 if(setters.length&&team.filter(slow).length>=4){
  const room=(reason,next)=>decide('room',reason,next);
  if(lead.some(i=>setters.includes(i)))return room('setter-leading');
  if(publicSix.some(s=>move(s,'trickroom')))return room('opposing-room');
  if(publicSix.some(s=>move(s,'roar')||move(s,'whirlwind')))return room('phazing');
  const payoff=lead.find(i=>slow(at(i))&&(move(at(i),'eruption')||move(at(i),'waterspout')))??lead.find(i=>slow(at(i)));
  if(!payoff)return room('preserve-fast-mode');
  const taunt=publicSix.some(s=>move(s,'taunt'));
  const options=setters.filter(i=>!taunt||ability(at(i),'magicbounce')||id(at(i).item)==='mentalherb');
  if(!options.length)return room('taunt-risk');
  const score=i=>4*Number(four.includes(i))+2*Number(ability(at(i),'magicbounce'))+Number(move(at(i),'protect'));
  options.sort((a,b)=>score(b)-score(a));
  const i=options[0];
  return room(four.includes(i)?'promote-setter':'bring-setter',promote(i,1-lead.indexOf(payoff)));
 }
 const plans=[
  ['rain','drizzle',s=>ability(s,'swiftswim')||move(s,'electroshot')],
  ['sand','sandstream',s=>ability(s,'sandrush')],
  ['psychic','psychicsurge',s=>move(s,'expandingforce')],
  ['sun','drought',s=>ability(s,'chlorophyll')]
 ];
 for(const [name,source,uses] of plans){
  const i=team.findIndex(s=>ability(s,source))+1;
  if(!i||!team.some(uses))continue;
  const user=lead.find(j=>j!==i&&uses(at(j)));
  if(!user)continue;
  const hold=reason=>decide(name,reason);
  if(lead.includes(i))return hold('field-ready');
  if(!four.includes(i))return hold('preserve-four');
  const rival=name==='psychic'?['grassysurge','electricsurge','mistysurge']:['drought','drizzle','sandstream','snowwarning','cloudnine','airlock'].filter(a=>a!==source);
  if(publicSix.some(s=>rival.includes(id(s.ability))))return hold('contested-field');
  return decide(name,'activate-field',promote(i,1-lead.indexOf(user)));
 }
 if(team.some(s=>ability(s,'commander'))&&team.some(s=>id(s.species)==='dondozo')){
  const pair=four.filter(i=>ability(at(i),'commander')||id(at(i).species)==='dondozo');
  return decide('commander',pair.length<2?'alternative-mode':pair.every(i=>lead.includes(i))?'immediate':'delayed');
 }
 return decide('flex','no-preview-dependency');
}
