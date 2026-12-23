import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {adapt} from '../adaptive/preview.mjs';
import {classify} from '../archetype/classify.mjs';

// Evaluate the installed lead loop unchanged on every route in an isolated
// in-memory module. The native player still samples exactly once.
const file=new URL('../../champions-lab/src/engine/policy/preview.ts',import.meta.url);
const source=readFileSync(file,'utf8');
assert.equal(createHash('sha256').update(source).digest('hex'),
 '7a3752ccf9c2c39832410ce35b621b8317f965cbc7f613484af83c9b1b7bcef9');
const expanded=source.replace('const chosenRoute = myRoutes[sample(sol.row, u)];',
 'return myRoutes.map((chosenRoute,i)=>{')
 .replace(/return \{brings: myBrings,.*?;/,
 'return {...chosenRoute,leadScores,expected:payoff[i].reduce((s,v,j)=>s+v*sol.col[j],0)}; });')
 .replace(/from '(.+?)'/g,(_,path)=>"from '"+new URL(path,file)+"'");
const {analyzePreview,unitOf,duel}=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(expanded)).toString('base64'));

const has=(units,tag)=>units.some(u=>u.tags.has(tag));
const ability=(units,name)=>units.some(u=>u.ability===name);
const move=(units,name)=>units.some(u=>u.moves.includes(name));
const grass=units=>ability(units,'grassysurge')&&ability(units,'unburden')&&
 units.some(u=>u.ability==='unburden'&&/^grassy ?seed$/i.test(u.set.item));
const attacks=(dex,u)=>u.moves.map(m=>dex.getMove(m)).filter(m=>m&&m.category!=='Status');
const hits=(dex,units,t)=>units.some(u=>attacks(dex,u).some(m=>dex.effectiveness(m.type,t.types)>1));

export function rank(dex,info){
 const {tags,plan,trapping}=classify(info.oppTeam);
 const tag=t=>tags.includes(t);
 const mine=info.myTeam.map(s=>unitOf(dex,s,false));
 const foes=info.oppTeam.map(s=>unitOf(dex,s,true));
 const cache=new Map();
 const routes=analyzePreview(dex,info,0);
 assert.equal(new Set(routes.map(r=>r.bring.join())).size,15);
 const candidates=[];
 for(const {bring,units,expected,leadScores,mega} of routes){
  assert.equal(leadScores.length,6);
  let score=expected;
  for(const t of foes){
   if(hits(dex,units,t))score+=.035;
   if(units.some(u=>attacks(dex,t).every(m=>dex.effectiveness(m.type,u.types)<=1)))score+=.018;
   // Symmetrize the coverage term to cancel the unilateral priority bias.
   score+=.02*Math.max(...units.map(u=>(duel(dex,u,t,cache)-duel(dex,t,u,cache))/2));
  }
  if(mega!==null)score+=.025;
  if(grass(units))score+=.11;
  if(tag('terrain')&&ability(units,'grassysurge'))score+=.04;
  if(ability(units,'snowwarning')&&move(units,'auroraveil'))
   score+=tags.some(t=>/rain|sun|sand/.test(t)&&t!=='terrain')?.04:.10;
  if((plan==='wind'||tag('fast-offense'))&&(has(units,'speedctl')||has(units,'tailwind')))score+=.09;
  if(plan==='room'&&units.some(u=>u.stats.spe<70))score+=.07;
  if((tag('commander')||tag('setup'))&&ability(units,'unaware'))score+=.12;
  if(ability(units,'shadowtag')&&move(units,'perishsong'))score+=.025*trapping.potentialTargets;
  if(move(units,'clangoroussoul')&&has(units,'fakeout'))score+=.06;
  const commander=pair=>ability(pair,'commander')&&pair.some(u=>u.set.species==='Dondozo');
  if(commander(units)&&['stat-reset','unaware','boost-copy','phazing'].some(tag))score-=.16;
  for(const [i,{pair,score:opening}] of leadScores.entries()){
   const leads=pair.map(j=>units[bring.indexOf(j)]);
   let adjusted=opening;
   if(tag('priority-block'))adjusted-=.25*leads.filter(u=>u.tags.has('fakeout')).length;
   // Ablation removes only the additional opening bonus.
   if(has(leads,'fakeout')&&move(leads,'clangoroussoul'))adjusted+=.25;
   if(commander(leads))adjusted-=tag('stat-reset')||tag('unaware')?.55:.28;
   if(plan==='room'&&has(leads,'tailwind'))adjusted-=.25;
   const choice='team '+[...pair,...bring.filter(j=>!pair.includes(j))].map(j=>j+1).join('');
   candidates.push({choice,mega,first:i===0,score,joint:score+.32*adjusted});
  }
 }
 const best=(pool,key)=>pool.reduce((a,b)=>a[key]>=b[key]?a:b);
 const B=best(candidates.filter(c=>c.first),'score'),C=best(candidates,'joint');
 return {routes,B:B.choice,C:C.choice,omitted:choice=>{
  const four=[...choice.slice(5)].map(n=>mine[n-1]);
  return foes.filter(t=>hits(dex,mine,t)&&!hits(dex,four,t)).map(t=>t.set.species);
 }};
}

export function decide(original,info,scope,history,compute){
 const d={};
 const exact=adapt(original,info,scope.trainer,scope.teamHash,history,d);
 return d.reason==='unseen-roster'||d.reason==='unmatched-team-version'?compute():exact;
}
