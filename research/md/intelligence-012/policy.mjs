import assert from 'node:assert/strict';
import {digest} from './core.mjs';

// Include ordered exact sets, per-position policies, RNG, runtime and evaluator provenance.
// The panel label and candidate alias do not affect a battle.
export function matchupKey({engine, p1, p2, p1Player, p2Player, seed, keepLog}) {
  assert(engine && seed && p1 && p2 && p1Player && p2Player);
  return digest({engine,p1,p2,p1Player,p2Player,seed,keepLog});
}

export function cannotCatch(points, incumbent, remainingGames) {
  assert(Number.isInteger(remainingGames) && remainingGames>=0);
  return points+remainingGames<incumbent;
}

export function applyEdits(team, edits) {
  const seen=new Set();
  return team.map(set=>{
    if(!Object.hasOwn(edits,set.species)) return set;
    seen.add(set.species);
    const change=edits[set.species];
    if(change.moves) for(const move of Object.keys(change.moves)) assert(set.moves.includes(move),'Stale move edit: '+move);
    return {...set,...change,moves:set.moves.map(move=>change.moves?.[move]??move)};
  }).map((set,index,sets)=>{
    if(index===sets.length-1)assert.equal(seen.size,Object.keys(edits).length,'Stale species edit');
    return set;
  });
}

// Only orders proposals. Trick Room beside Tailwind and mixed offense can both be
// useful, so neither becomes an exclusion criterion.
export function contextualValue(set, partners, moveFor) {
  const ability=partners.map(p=>p.ability);
  let score=0;
  if(set.item==='Grassy Seed'&&ability.includes('Grassy Surge'))score+=2;
  if(set.item==='Electric Seed'&&ability.includes('Electric Surge'))score+=2;
  if(set.ability==='Commander'&&partners.some(p=>p.species==='Dondozo'))score+=2;
  if(set.moves.includes('Solar Beam')&&(ability.includes('Drought')||
    partners.some(p=>p.item==='Charizardite Y')||set.item==='Charizardite Y'))score+=2;
  const active=new Set(set.moves.map(moveFor).filter(m=>m?.category!=='Status'&&m?.basePower)
    .map(m=>({type:m.type,category:m.category})).map(m=>m.type));
  const friendly=new Set(partners.flatMap(p=>p.moves).map(moveFor)
    .filter(m=>m?.category!=='Status'&&m?.basePower).map(m=>m.type));
  score+=[...active].filter(type=>!friendly.has(type)).length;
  return score;
}

export function contextualProposal(team, pool, moveFor, eligible) {
  const choices=[];
  for(const [slot,current] of team.entries()){
    const partners=team.filter((_,i)=>i!==slot);
    const before=contextualValue(current,partners,moveFor);
    for(const set of pool){
      if(set.species!==current.species||digest(set)===digest(current))continue;
      const gain=contextualValue(set,partners,moveFor)-before;
      if(gain>0)choices.push({slot,set,gain,id:digest(set)});
    }
  }
  choices.sort((a,b)=>b.gain-a.gain||a.id.localeCompare(b.id)||a.slot-b.slot);
  for(const {slot,set,gain} of choices){
    const candidate=team.map((old,i)=>i===slot?set:old);
    if(eligible(candidate))return {sets:candidate,slot,gain};
  }
  return null;
}
