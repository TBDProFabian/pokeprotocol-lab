// Original offline diagnostic: purpose/action decomposition, not a battle policy.
// No third-party implementation, LLM, hidden sets, or future battle outcomes used in keys.
import assert from 'node:assert/strict';
const table={
 blizzard:'spread-damage',hypervoice:'spread-damage',
 closecombat:'targeted-damage',dracometeor:'targeted-damage',gunkshot:'targeted-damage',
 highhorsepower:'targeted-damage',kowtowcleave:'targeted-damage',moonblast:'targeted-damage',shadowball:'targeted-damage',woodhammer:'targeted-damage',
 grassyglide:'conditional-priority-damage',suckerpunch:'conditional-priority-damage',
 fakeout:'priority-disruption',protect:'protect',tailwind:'speed-control',calmmind:'setup',swordsdance:'setup',
};
export function role(a){
 if(a[1]==='switch')return 'switch';
 if(a[1]==='pass')return 'pass';
 if(a[1]!=='move')return 'unknown';
 return table[a[2]]??'unknown';
}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const low=hp=>hp<=1?'under-half':'half-or-more';
const speed=s=>[s.field.trickRoom>0,s.own.conditions.some(([k,v])=>k==='tailwind'&&v>0),s.opp.conditions.some(([k,v])=>k==='tailwind'&&v>0)];
const targetBucket=(a,s)=>{
 const r=role(a);
 if(r==='switch'||r==='pass')return r;
 if(['protect','setup','speed-control','spread-damage'].includes(r))return 'field';
 // Named target of a damaging action must uniquely exist in public opposing actives.
 const t=s.opp.active.filter(p=>p.species===a[3]);
 return t.length===1&&!s.own.active.some(p=>p.species===a[3])?low(t[0].hp):'unknown';
};
const partnerRelation=(a,p)=>role(a).includes('damage')&&role(p).includes('damage')&&a[3]!=='field'&&p[3]!=='field'?(a[3]===p[3]?'same-target':'different-target'):'not-two-targeted-attacks';
const safeMove=(a)=>a[1]==='move'&&role(a)!=='unknown';
// Restrict to an isolated changed slot. Simultaneous changes are retained but no individual credit assigned.
// Switches are excluded from generalization: bench HP, typing, ability, hazards etc. are not all in this archive.
export function conceptKeys(s){
 const map=x=>new Map(x.map(a=>[a[0],a]));
 const b=map(s.base),a=map(s.alternative);
 if(b.size!==2||a.size!==2||[...b.keys()].some(k=>!a.has(k)))return null;
 const changed=[...b.keys()].filter(k=>!eq(b.get(k),a.get(k)));
 if(changed.length!==1)return null;
 const actor=changed[0],from=b.get(actor),to=a.get(actor),partner=b.get([...b.keys()].find(k=>k!==actor));
 if(![from,to,partner].every(safeMove)||from[4]!==to[4])return null;
 const p=s.state.own.active.find(m=>m.species===actor);
 if(!p)return null;
 const targets=[targetBucket(from,s.state),targetBucket(to,s.state),targetBucket(partner,s.state)];
 if(targets.includes('unknown'))return null;
 const relative=[partnerRelation(from,partner),partnerRelation(to,partner)];
 // At the most-specific intent level retain actor and concrete changed move IDs, partner intent, relevant observed target health and joint targeting.
 const transition=[actor,from[2],to[2],!!from[4],role(partner),!!partner[4],targets,relative];
 const ctx=[s.state.phase,Math.min(2,s.state.own.alive-s.state.opp.alive),speed(s.state),low(p.hp),p.status,p.boosts,
   s.state.field.weather,s.state.field.terrain,s.state.own.conditions,s.state.opp.conditions,
   // Guard interactions that cannot be treated as ordinary doubles turns.
   s.state.own.active.map(m=>m.volatiles.filter(v=>v!=='stall')).flat().sort(),
   s.state.opp.active.map(m=>m.volatiles.filter(v=>v!=='stall')).flat().sort()];
 const abstract=[role(from),role(to),role(partner),targets,relative,!!from[4],!!partner[4]];
 return {transition,contextual:[transition,ctx],intent:[abstract,ctx]};
}
export function uniqueSamples(samples){
 const seen=new Map();
 for(const s of samples){
  const k=s.token+'|'+JSON.stringify(s.alternative);
  if(seen.has(k)){
   const p=seen.get(k);assert.equal(s.baseWin,p.baseWin);assert.equal(s.alternativeWin,p.alternativeWin);assert.equal(s.family,p.family);
   continue;
  }
  seen.set(k,s);
 }
 return [...seen.values()];
}
export function support(rows){
 const groups=new Map();
 for(const r of rows){const a=groups.get(r.family)??[];a.push(r);groups.set(r.family,a);}
 const votes=[...groups.entries()].map(([family,x])=>({family,event:x[0].event,mean:x.reduce((n,s)=>n+Number(s.alternativeWin)-Number(s.baseWin),0)/x.length,n:x.length}));
 const up=votes.filter(v=>v.mean>0),down=votes.filter(v=>v.mean<0),mean=votes.reduce((n,v)=>n+v.mean,0)/Math.max(votes.length,1);
 const events=new Set(votes.map(v=>v.event)).size,positiveEvents=new Set(up.map(v=>v.event)).size;
 return {comparisons:rows.length,families:votes.length,events,positiveEvents,up:up.length,down:down.length,mean,
 rescued:rows.filter(s=>s.alternativeWin&&!s.baseWin).length,regressed:rows.filter(s=>s.baseWin&&!s.alternativeWin).length,
 qualifying:votes.length>=3&&events>=2&&positiveEvents>=2&&up.length>=2&&up.length>=2*down.length&&mean>=.2,
 votes};
}
