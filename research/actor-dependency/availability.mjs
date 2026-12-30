// A resource-pool contract, not a new battle policy. No species bonus.
// Input must describe one simulated side with native/public flags reconciled.
export function availability(mons){
 if(!Array.isArray(mons)||new Set(mons.map(x=>x.slot)).size!==mons.length)throw Error('ambiguous roster');
 const alive=mons.filter(m=>!m.fainted&&m.hp>0);
 for(const m of alive){
  if(!Array.isArray(m.volatiles))throw Error('missing volatile flags');
  if(m.illusion||m.transformed||m.ability==='illusion'||m.volatiles.includes('transform'))throw Error('unsupported illusion/transform role state');
  if(m.volatiles.includes('commanding')&&m.volatiles.includes('commanded'))throw Error('ambiguous dependency state');
 }
 const passengers=alive.filter(m=>m.volatiles.includes('commanding')),hosts=alive.filter(m=>m.volatiles.includes('commanded'));
 if(passengers.length!==hosts.length||passengers.length>1)throw Error('unmatched commander dependency');
 const latent=[];
 if(passengers.length){
  const p=passengers[0],h=hosts[0];
  if(!p.active||!h.active||p.position===h.position||p.slot===h.slot)throw Error('unsupported commander placement');
  // The passenger is still a surviving resource. It is neither a present
  // damage responder nor a target while commanded. Do not predict release.
  latent.push({slot:p.slot,species:p.species,hostSlot:h.slot,hostSpecies:h.species,reason:'commander',release:'native volatile cleared'});
 }
 const latentSlots=new Set(latent.map(m=>m.slot));
 const available=alive.filter(m=>!latentSlots.has(m.slot));
 if(alive.length!==available.length+latent.length)throw Error('resource accounting failed');
 return {alive:alive.length,available:available.map(m=>({slot:m.slot,species:m.species,active:m.active})),latent};
}
