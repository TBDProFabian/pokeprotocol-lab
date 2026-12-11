import assert from 'node:assert/strict';

export function roundRobin(n) {
  assert(Number.isSafeInteger(n) && n >= 2);
  const rotation=Array.from({length:n},(_,i)=>i);
  if(n%2)rotation.push(-1);
  const pairs=[];
  for(let round=0;round<rotation.length-1;round++){
    for(let i=0;i<rotation.length/2;i++){
      const a=rotation[i], b=rotation[rotation.length-1-i];
      if(a>=0&&b>=0)pairs.push({round,a:Math.min(a,b),b:Math.max(a,b)});
    }
    rotation.splice(1,0,rotation.pop());
  }
  return pairs;
}

// L2-regularized Bradley–Terry fit, with draws treated as half points.
export function rate(size, games) {
  const skills=Array(size).fill(0), opponents=Array.from({length:size},()=>new Set());
  for(const {a,b} of games){opponents[a].add(b);opponents[b].add(a);}
  for(let iteration=0;iteration<200;iteration++){
    const gradient=skills.map(s=>-s);
    for(const {a,b,points} of games){
      const residual=points-1/(1+Math.exp(skills[b]-skills[a]));
      gradient[a]+=residual;gradient[b]-=residual;
    }
    for(let i=0;i<size;i++)skills[i]+=gradient[i]*.1/(1+opponents[i].size);
  }
  return skills.map((skill,i)=>({rating:1500+400/Math.log(10)*skill,opponents:opponents[i].size}));
}
