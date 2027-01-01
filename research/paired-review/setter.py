"""Sequential diagnostic only. Use fixed archived rosters and no Froslass swap rule."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
def change(a,b):
    global s
    assert s.count(a)==1
    s=s.replace(a,b)
change('return {trace:trace.decisions,',"""const mechanics=result.log.filter(l=>l.startsWith('|-activate|'+side)&&l.includes('Commander')||
   l.startsWith('|move|'+side)&&l.includes('|Trick Room|')||
   l.startsWith('|-fieldstart|move: Trick Room')||l.startsWith('|-fieldend|move: Trick Room'));
 return {mechanics,trace:trace.decisions,""")
change('seed,keepLog:true','seed:roomSeed,keepLog:true')
change('result.seed===seed','result.seed===roomSeed')
change(' const agents=flip?',""" if(style==='reserveSetter'||style==='leadSetter')alter(us,four=>{
  assert.deepEqual(four.slice().sort(),[2,3,5,6]);assert.equal(four[3],5);
  four[3]=1;
  if(style==='leadSetter')[four[0],four[3]]=[four[3],four[0]];
  return four;
 });
 const agents=flip?""")
s+=r"""
let roomSeed;
{
 const sets=parseSheet(json(root+'dec24.json').find(f=>f.id===124)).team;
 assert(validateTeam(sets).ok&&fingerprint(sets));
 assert.deepEqual(sets.map(base),['Hatterene','Mawile','Araquanid','Indeedee','Mudsdale','Torkoal']);
 all.roomTest={sets};
 const subset=[[1056,false],[1074,false],[1074,true],[1104,false],[1104,true]];
 const seeds=new Set();
 for(const [id,flip] of subset){
  const seed='archetype-check-1|'+id+'|'+Number(flip),f=field.test.find(x=>x.id===id);
  for(let i=0;i<=6;i++){
   roomSeed=i?seed+'|setter-v1|'+i:seed;
   const token=seedFrom(roomSeed).join();assert(!seeds.has(token));seeds.add(token);
   const run=style=>play('roomTest',f,seed,flip,style,'holdout');
   const a=run('native'),b=run('reserveSetter'),c=run('leadSetter');
   if(!i)assert(!a.win);
   assert.deepEqual(a.opp,b.opp);assert.deepEqual(b.opp,c.opp);
   assert.deepEqual(b.own,[...a.own.slice(0,3),0]);assert.deepEqual(c.own,[0,a.own[1],a.own[2],a.own[0]]);
   const pack=x=>({win:x.win,own:x.own,mechanics:x.mechanics,choice:x.opening.choice});
   fs.appendFileSync(out+'setter.jsonl',JSON.stringify({id,flip,i,normal:pack(a),reserve:pack(b),lead:pack(c)})+'\n');
  }
 }
 assert.equal(total.games,105);save('setter-summary.json',total);
}
"""
p.write_text(s)
