// A bounded decision intervention. Called only on public View and ranked legal joints.
// No actual opponent set selection, future rolls or outcomes are inputs.
const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const active=s=>s.mons.filter(m=>m.active&&!m.fainted).sort((a,b)=>a.position-b.position);
const bucket=hp=>Math.min(4,Math.floor(Math.max(0,hp)/25));
const boosts=m=>Object.entries(m.boosts??{}).filter(([,v])=>v!==0).sort((a,b)=>a[0].localeCompare(b[0]));
const sideInfo=s=>({alive:s.aliveCount,unknown:s.unrevealed,mega:s.megaUsed,conditions:Object.entries(s.conditions??{}).sort(),active:active(s).map(m=>({species:id(m.species),types:m.types.slice().sort(),hp:bucket(m.hpPct),status:m.status,boosts:boosts(m),volatiles:[...(m.volatiles??[])].sort(),item:id(m.item),ability:id(m.ability),first:m.moveActions===0,protectStreak:m.protectStreak,lastMove:id(m.lastMove)}))});
export function publicState(view){
 return {phase:view.turn<=4?'early':'mid',own:sideInfo(view.me),opp:sideInfo(view.opp),
 field:{weather:id(view.field.weather),terrain:id(view.field.terrain),trickRoom:view.field.trickRoom,gravity:view.field.gravity}};
}
export function eligible(view){
 if(view.turn<3||view.turn>6||view.request.forceSwitch||!view.request.active)return false;
 if(active(view.me).length!==2||active(view.opp).length<1)return false;
 const delta=view.me.aliveCount-view.opp.aliveCount;
 if(delta>0)return true;
 // Conservative upper bound for unrevealed enemy HP; no hidden HP is used.
 const own=view.me.mons.filter(x=>!x.fainted).reduce((s,x)=>s+x.hpPct/100,0);
 const enemy=view.opp.mons.filter(x=>!x.fainted).reduce((s,x)=>s+x.hpPct/100,view.opp.unrevealed);
 return delta===0&&own-enemy>=.5;
}
export function actionSignature(view,joint){
 // Stable semantics, not native move indexes/bench indexes or player nicknames.
 return joint.map(a=>{
  const actor=active(view.me).find(x=>x.position===a.slot);
  if(!actor)return ['empty','pass'];
  if(a.kind==='pass')return [id(actor.species),'pass'];
  if(a.kind==='switch'){const target=view.me.mons.find(x=>x.slot===a.to-1);return [id(actor.species),'switch',id(target?.species)];}
  let target='field';
  if(a.target>0)target=id(active(view.opp).find(x=>x.position===a.target-1)?.species)||'empty';
  else if(a.target<0)target=id(active(view.me).find(x=>x.position===-a.target-1)?.species)||'empty';
  return [id(actor.species),'move',id(a.id),target,!!a.mega];
 }).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
const compare=(a,b)=>b.value-a.value||a.choice.localeCompare(b.choice);
export function alternatives(view,ranked,actual,encode){
 const rows=ranked.map(x=>({choice:encode(x.joint),signature:actionSignature(view,x.joint),eval:x.eval}));
 const base=rows.find(x=>x.choice===actual);
 if(!base)return null;
 const good=rows.filter(x=>x.choice!==actual&&x.eval.score>=base.eval.score-.35);
 // Pressure emphasizes immediate progress over extra setup; preserve emphasizes immediate defensive cost.
 // Always stay inside a precommitted small base-score tolerance.
 const best=(fn)=>good.map(x=>({...x,value:fn(x.eval)})).sort(compare)[0]??base;
 const P=best(e=>e.score+.30*e.offense-.35*Math.max(0,e.support));
 const S=best(e=>e.score-.35*e.defense);
 // Don't force an alternative merely because it exists: preference must beat actual under its own objective.
 const scoreP=e=>e.score+.30*e.offense-.35*Math.max(0,e.support),scoreS=e=>e.score-.35*e.defense;
 return {base,P:scoreP(P.eval)>scoreP(base.eval)+.005?P:base,S:scoreS(S.eval)>scoreS(base.eval)+.005?S:base};
}
