// Structural support on the submitted roster. Does not predict activation.
const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const seeds={
 grassyseed:['grassysurge','grassyterrain'],electricseed:['electricsurge','electricterrain'],
 psychicseed:['psychicsurge','psychicterrain'],mistyseed:['mistysurge','mistyterrain']
};
export function dependencies(team,megaAbility=()=>null){
 const sources=team.map(s=>new Set([id(s.ability),id(megaAbility(s)),...s.moves.map(id)]));
 const issues=[];
 for(const [i,s] of team.entries()){
  function check(kind,needed,severity){
   if(!sources.some(set=>needed.some(x=>set.has(x))))issues.push({species:s.species,kind,severity});
  }
  const item=id(s.item);
  if(Object.hasOwn(seeds,item))check(item,seeds[item],'external-only');
  if(s.moves.some(m=>id(m)==='electroshot')&&item!=='powerherb')
   check('electroshot',['drizzle','raindance','primordialsea'],'charge-turn');
  if(s.moves.some(m=>id(m)==='auroraveil'))
   check('auroraveil',['snowwarning','snowscape','chillyreception'],'external-only');
 }
 return issues;
}
export function prospectiveSnow(action,mon,dex){
 if(action.kind!=='move'||action.id!=='auroraveil'||!action.mega||!mon?.canMega)return false;
 const mega=dex.megaForStone(id(mon.item));
 return !!mega&&mega.baseId===dex.getSpecies(mon.species)?.id&&id(dex.getSpecies(mega.name)?.abilities?.[0])==='snowwarning';
}
