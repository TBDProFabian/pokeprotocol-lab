// Offline-only paired policy memory. Never read a held-out outcome at inference.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const FORMAT='gen9championsvgc2026regmd';
export const ARMS=['A','B','C','D']; // A prior V1; B joint preview inside original four; C V2 turn only; D B+C.
const id=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const FEATURES={
 weather:new Set(['drizzle','drought','sandstream','snowwarning','raindance','sunnyday','sandstorm','snowscape']),
 speed:new Set(['tailwind','icywind','electroweb','trickroom','thunderwave','rocktomb']),
 denial:new Set(['fakeout','followme','ragepowder','wideguard','quickguard','taunt','encore','armortail','dazzling','queenlymajesty','psychicsurge']),
 setup:new Set(['nastyplot','swordsdance','calmmind','bulkup','dragondance','quiverdance','commander','geomancy','irondefense']),
 priority:new Set(['suckerpunch','thunderclap','grassyglide','extremespeed','aquajet','bulletpunch','iceshard','shadowsneak','machpunch']),
 spread:new Set(['hypervoice','makeitrain','heatwave','blizzard','earthquake','rockslide','dragonenergy','discharge','dazzlinggleam','muddywater','surf','expandingforce']),
 sustain:new Set(['recover','roost','pollenpuff','lifedew','auroraveil','reflect','lightscreen','healpulse','slackoff']),
};
export function profile(team){
 assert(Array.isArray(team)&&team.length===6);
 const species=team.map(s=>id(s.species)).sort(), tokens=new Set(),roles=new Set();
 for(const s of team){
  const mo=s.moves.map(id).sort(),ability=id(s.ability),item=id(s.item);
  tokens.add(id(s.species)+'|'+ability+'|'+item);
  for(const m of mo){tokens.add(id(s.species)+'|'+m);for(const [k,v] of Object.entries(FEATURES))if(v.has(m))roles.add(k+':'+m);}
  for(const [k,v] of Object.entries(FEATURES))if(v.has(ability))roles.add(k+':'+ability);
 }
 // No EVs, identity, private data, actual lead, or battle result.
 const sets=team.map(s=>[id(s.species),id(s.ability),id(s.item),s.moves.map(id).sort()]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 return {fingerprint:digest([FORMAT,sets]),species,tokens:[...tokens].sort(),roles:[...roles].sort()};
}
const jac=(a,b)=>{
 const aa=new Set(a),bb=new Set(b),n=[...aa].filter(x=>bb.has(x)).length;
 return n/Math.max(1,new Set([...aa,...bb]).size);
};
export function similarity(a,b){
 return .5*jac(a.species,b.species)+.3*jac(a.tokens,b.tokens)+.2*jac(a.roles,b.roles);
}
function validBattle(b){
 return b&&typeof b.win==='boolean'&&b.evidence?.valid===true&&Number.isInteger(b.evidence.attempts)&&b.evidence.attempts>0&&['rejected','recovered','defaults','fallbacks'].every(k=>b.evidence[k]===0);
}
export function fit(rows,identity){
 assert(identity.format===FORMAT&&/^[a-f0-9]{64}$/.test(identity.teamHash)&&/^[a-f0-9]{64}$/.test(identity.fieldDigest));
 const ids=new Set(), groups=new Map();
 for(const r of rows){
  assert(r.kind==='exposed-training'&&typeof r.seed==='string'&&typeof r.event==='string'&&r.publicProfile?.fingerprint);
  assert(ARMS.every(a=>validBattle(r.battles[a])),'invalid or incomplete matched evidence');
  const k=r.nativeToken;assert(typeof k==='string'&&!ids.has(k),'duplicate native seed');ids.add(k);
  const p=r.publicProfile,g=groups.get(p.fingerprint)??{profile:p,event:r.event,rows:[]};
  assert(g.event===r.event,'roster assigned to two events');g.rows.push({seed:r.seed,nativeToken:k,side:r.side,wins:Object.fromEntries(ARMS.map(a=>[a,r.battles[a].win]))});
  groups.set(p.fingerprint,g);
 }
 return {schema:'pokeprotocol.strategy-advisor.v1',scope:'exposed training only; never automatic promotion',identity,arms:ARMS,groups:[...groups.values()].sort((a,b)=>a.profile.fingerprint.localeCompare(b.profile.fingerprint)),games:rows.length};
}
export function recommend(model,identity,p){
 assert(model.schema==='pokeprotocol.strategy-advisor.v1');
 if(digest(model.identity)!==digest(identity))return {arm:'A',reason:'incompatible version',neighbors:0};
 // Exact sheet observations are allowed only in training; the gate independently checks novel roster exclusion.
 // Neighbors use public sheet features, not observed choice or result.
 const neighbors=model.groups.map(g=>({g,s:similarity(p,g.profile)})).filter(x=>x.s>=.25).sort((a,b)=>b.s-a.s||a.g.profile.fingerprint.localeCompare(b.g.profile.fingerprint)).slice(0,16);
 const events=new Set(neighbors.map(x=>x.g.event));
 if(neighbors.length<8||events.size<3)return {arm:'A',reason:'insufficient distinct roster/event support',neighbors:neighbors.length,events:events.size};
 // One vote per roster, rather than counting repeated seeds as independent matchups.
 const ranked=ARMS.slice(1).map(arm=>{
  const ds=neighbors.map(({g,s})=>({weight:s,delta:g.rows.reduce((n,r)=>n+Number(r.wins[arm])-Number(r.wins.A),0)/g.rows.length}));
  const total=ds.reduce((s,x)=>s+x.weight,0),mean=ds.reduce((s,x)=>s+x.weight*x.delta,0)/total;
  const positive=ds.filter(x=>x.delta>0).length,negative=ds.filter(x=>x.delta<0).length;
  // Conservative abstention: require meaningful average improvement and multiple distinct positive matchups.
  return {arm,mean,positive,negative,qualified:mean>=.10&&positive>=5&&positive>=2*negative};
 }).sort((a,b)=>b.mean-a.mean||a.arm.localeCompare(b.arm));
 const best=ranked.find(x=>x.qualified);
 return {arm:best?.arm??'A',reason:best?'paired roster support':'no sufficiently supported advantage',neighbors:neighbors.length,events:events.size,
    ranked,neighborIds:neighbors.map(x=>x.g.profile.fingerprint)};
}
