export const key = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g,'');

const attackNatures=new Set(['bold','modest','calm','timid']);
const specialNatures=new Set(['adamant','impish','careful','jolly']);
const alternateDamage=new Set(['bodypress','foulplay','seismictoss','nightshade','superfang',
 'naturesmadness','ruination','endeavor','finalgambit','counter','mirrorcoat','metalburst','psywave',
 'dragonrage','sonicboom','bide','guillotine','horndrill','sheercold','fissure']);
export function roleProblems(set,moveFor){
 const attacks=set.moves.map(moveFor).filter(move=>move&&move.category!=='Status');
 const direct=attacks.filter(move=>!alternateDamage.has(key(move.name)));
 const categories=new Set(direct.map(move=>move.category));
 const problems=[];
 const nature=key(set.nature), item=key(set.item);
 if(direct.length&&categories.size===1){
  const isPhysical=categories.has('Physical');
  const lowered=isPhysical?attackNatures:specialNatures;
  if(lowered.has(nature))problems.push('nature lowers the only offensive stat used by ordinary attacks');
  if(item===(isPhysical?'choicespecs':'choiceband')&&attacks.length===direct.length)
   problems.push('Choice item boosts neither of the equipped damaging moves');
 }
 return problems;
}
export function assessSet(set,usage,moveFor){
 const species=key(set.species),profile=usage.sets[species]??{};
 const measures=[['species',species,usage.species[species]],
  ['nature',key(set.nature),profile.nature?.[key(set.nature)]],
  ['ability',key(set.ability),profile.ability?.[key(set.ability)]],
  ...set.moves.map(move=>['move',key(move),profile.move?.[key(move)]])];
 const low=measures.filter(([, ,value])=>value==='low').map(([kind,id])=>({kind,id}));
 const unknown=measures.filter(([, ,value])=>value!=='low'&&value!=='active').map(([kind,id])=>({kind,id}));
 const role=roleProblems(set,moveFor);
 const status=role.length?'incoherent':low.length?'low':unknown.length?'unmeasured':'active';
 return {status,low,unknown,role};
}

// Review signals are deliberately separate from eligibility. Mixed attacks,
// priority, utility and unusual speed plans can be viable on a specific field.
const lowersSpeed = new Set(['brave','relaxed','quiet','sassy']);
export function coherenceAdvisories(sets, moveFor, baseSpecies) {
 const hasDondozo=sets.some(set=>key(baseSpecies(set))==='dondozo');
 return sets.flatMap((set,slot)=>{
  const moves=set.moves.map(moveFor).filter(Boolean);
  const ordinary=moves.filter(move=>!alternateDamage.has(key(move.name)));
  const ids=new Set(moves.map(move=>key(move.name)));
  const notices=[];
  const nature=key(set.nature),item=key(set.item);
  const evs=set.evs??{};
  const hasPhysical=ordinary.some(move=>move.category==='Physical');
  const hasSpecial=ordinary.some(move=>move.category==='Special');
  if(hasPhysical&&hasSpecial&&evs.atk>=24&&evs.spa===0&&attackNatures.has(nature))
   notices.push('mixed-attack-special-investment-review');
  if(hasPhysical&&hasSpecial&&evs.spa>=24&&evs.atk===0&&attackNatures.has(nature))
   notices.push('mixed-attack-physical-slot-review');
  if(hasPhysical&&hasSpecial&&evs.atk>=24&&evs.spa===0&&specialNatures.has(nature))
   notices.push('mixed-attack-special-slot-review');
  if(item==='choicescarf'&&lowersSpeed.has(nature)&&evs.spe>=24)
   notices.push('choice-scarf-speed-threshold-review');
  if(item==='focussash'&&ids.has('dragonenergy'))
   notices.push('focus-sash-hp-scaling-review');
  if(key(baseSpecies(set))==='tatsugiri'&&key(set.ability)==='commander'&&!hasDondozo)
   notices.push('commander-without-dondozo');
  return notices.map(code=>({slot,species:set.species,code}));
 });
}
