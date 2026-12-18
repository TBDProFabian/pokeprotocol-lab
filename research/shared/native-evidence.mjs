// Compare the overlay trace against independent policy calls, including forced switches.
// Retain only counts outside this process.
export function tracePlayers(players) {
 const decisions=[];
 const traced=players.map((player,i)=>{
  const side=i===0?'p1':'p2';
  const record=(turn,request,choice)=>{
   decisions.push({turn,side,request,choice});
   return choice;
  };
  return {
   name:player.name, wantsFork:player.wantsFork, end:player.end?.bind(player),
   preview:info=>record(0,'preview',player.preview(info)),
   choose:(view,ctx)=>record(view.turn,view.request.forceSwitch?'forced-switch':'move',player.choose(view,ctx))
  };
 });
 return {players:traced,decisions};
}

export function audit(result,decisions) {
 const e=result.evidence;
 const events=Array.isArray(e?.events)?e.events:[];
 const counts={
  attempts:events.length,
  rejected:events.filter(a=>a?.kind==='rejected'||a?.accepted===false).length,
  recovered:events.filter(a=>a?.recovered===true).length,
  defaults:events.filter(a=>a?.kind==='default').length,
  fallbacks:events.filter(a=>a?.kind==='fallback').length,
 };
 const valid=e?.schema==='pokeprotocol.native-choices.v1' && e.selectionVerified===true &&
  e.termination==='win' && result.endedBy==='win' && ['p1','p2'].includes(result.winner) &&
  ['p1','p2'].every(side=>result[side].stats.invalid===0 &&
   events.filter(a=>a?.side===side && a.request==='preview').length===1 &&
   events.some(a=>a?.side===side && a.request==='move')) &&
  events.length===decisions.length && events.every((a,i)=>{
   const d=decisions[i];
   return a?.kind==='accepted' && a.accepted===true && a.recovered===false &&
    typeof a.choice==='string' && a.choice.trim() && !/\bdefault\b/i.test(a.choice) &&
    a.choice===d.choice && a.side===d.side && a.turn===d.turn && a.request===d.request;
  });
 return {...counts,valid};
}
