// Opt-in preview experiment. Keep the native four and original turn policy.
// Score the opening against all visible enemy pairs, including bad matchups.
import {unitOf,duel,estimateWeather} from '../src/engine/policy/preview.ts';
import {toID} from '../src/engine/dex.ts';

export function installTiming(player,dex,trace=(_x:any)=>{}){
 const original=player.preview.bind(player);
 player.preview=info=>{
  const choice=original(info);
  const bring=choice.slice(5).split('').map(Number);
  const mine=bring.map(n=>unitOf(dex,info.myTeam[n-1],false));
  const fish=mine.findIndex(u=>toID(u.species)==='dondozo');
  const sushi=mine.findIndex(u=>u.ability==='commander'&&toID(u.species).startsWith('tatsugiri'));
  if(fish<0||sushi<0)return choice;
  const foes=info.oppTeam.map(s=>unitOf(dex,s,true));
  if(foes.length<2)return choice;
  const cache=new Map(),scores=[];
  const reset=u=>u.ability==='unaware'||toID(u.set.item)==='mirrorherb'||
   u.moves.some(m=>['haze','clearsmog','psychup'].includes(m));
  for(let a=0;a<4;a++)for(let b=a+1;b<4;b++){
   const pair=[a,b],front=pair.map(i=>mine[i]);
   const now=pair.includes(fish)&&pair.includes(sushi);
   const back=!pair.includes(fish)&&!pair.includes(sushi);
   const values=[];
   for(let x=0;x<foes.length;x++)for(let y=x+1;y<foes.length;y++){
    const opp=[foes[x],foes[y]],weather=estimateWeather(dex,front,opp);
    const outlook=i=>opp.reduce((v,t)=>v+duel(dex,mine[i],t,cache,weather),0)/2;
    // A commanded Tatsugiri cannot take an independent action.
    let score=now?outlook(fish)+(opp.some(reset)?-0.45:0.20):(outlook(a)+outlook(b))/2;
    if(!now){
     const has=tag=>front.some(u=>u.tags.has(tag));
     if(has('fakeout')&&!opp.some(u=>['armortail','psychicsurge','queenlymajesty'].includes(u.ability))&&
       opp.some(u=>!u.types.includes('Ghost')&&u.ability!=='innerfocus'&&toID(u.set.item)!=='covertcloak'))score+=0.12;
     if(has('tailwind')&&!opp.some(u=>u.tags.has('trickroom'))&&
       front.some(u=>opp.some(t=>t.stats.spe>=u.stats.spe&&t.stats.spe<2*u.stats.spe)))score+=0.12;
     if(back&&has('pivot'))score+=0.06;
     if(has('spreader')&&!opp.some(u=>u.tags.has('wideguard')))score+=0.05;
    }
    values.push(score);
   }
   const mean=values.reduce((s,v)=>s+v,0)/values.length;
   scores.push({pair:pair.map(i=>bring[i]),mode:now?'immediate':back?'reserve':'split',score:0.75*mean+0.25*Math.min(...values)});
  }
  scores.sort((a,b)=>b.score-a.score);
  const lead=scores[0].pair;
  const selected='team '+[...lead,...bring.filter(n=>!lead.includes(n))].join('');
  trace({original:choice,selected,scores});
  return selected;
 };
}
