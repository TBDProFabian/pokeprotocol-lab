// Preserve protocol events even if the native log batches multiple lines in one string.
export function parseBattleLog(log,side) {
 if(!Array.isArray(log))throw Error('native battle log missing');
 const lines=log.flatMap(x=>String(x).split(/\r?\n/));
 let turn=0,veil=[],weather=[],electricMoves=0,commander=[];
 for(const line of lines){
  const p=line.split('|'),kind=p[1],owner=p[2]??'',detail=p[3]??'';
  if(kind==='turn'){const n=Number(owner);if(Number.isInteger(n)&&n>0)turn=n;}
  if(kind==='-weather')weather.push({turn,weather:owner});
  if(['-sidestart','-sideend'].includes(kind)&&owner.startsWith(side)&&/aurora\s*veil/i.test(detail))veil.push({turn,kind,line});
  if(kind==='-activate'&&owner.startsWith(side)&&line.includes('Commander'))commander.push(line);
  if(kind==='move'&&!owner.startsWith(side)&&['Thunderbolt','Thunder','Volt Switch','Volt Tackle','Electroweb','Wild Charge','Discharge','Nuzzle','Thunder Punch','Thunder Punch','Thunder Shock','Electro Ball'].includes(detail))electricMoves++;
 }
 return {turn,veil,weather,commander,electricMoves,firstVeil:veil.find(v=>v.kind==='-sidestart')?.turn??null};
}
