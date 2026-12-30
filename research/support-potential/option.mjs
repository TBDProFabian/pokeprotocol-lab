// Research-only potential for an unspent, legally available support action.
export const round=x=>Math.round(x*1e6)/1e6;
export function effectAvailable(id,conditions,weather){
 if(id==='tailwind')return !('tailwind' in conditions);
 if(id==='auroraveil')return !('auroraveil' in conditions)&&['snow','snowscape'].includes(weather);
 return false;
}
export function option(gain,risks,status){
 if(!Number.isFinite(gain)||!Array.isArray(risks)||risks.some(x=>!Number.isFinite(x)||x<0||x>1))throw Error('invalid support estimate');
 // Conservative union bound for individual immediate KO events, NOT a
 // true joint-attack probability. No separate benefit for merely knowing
 // a move whose activation has no predicted matchup effect.
 const reliability=Math.max(0,1-risks.reduce((a,b)=>a+b,0))*(status==='slp'||status==='frz'?0.5:1);
 return {gain:round(gain),reliability:round(reliability),value:round(Math.max(0,gain)*reliability)};
}
export function bestOption(options){
 return options.slice().sort((a,b)=>b.value-a.value||a.move.localeCompare(b.move)||a.species.localeCompare(b.species))[0]??null;
}
