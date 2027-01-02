"""Generate an isolated runner after paired-review/build.py."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
def patch(old,new):
    global s
    assert s.count(old)==1
    s=s.replace(old,new)
patch("if(style==='reserve')alter(them,([a,b,c,d])=>[c,d,a,b]);","assert(['keep','lead','rainBench'].includes(style));")
patch('seed,keepLog:true','seed:trialSeed,keepLog:true')
patch('result.seed===seed','result.seed===trialSeed')
patch(' const agents=flip?',""" alter(us,four=>{
  assert.deepEqual(four,fixture.advice.original);
  const sheet=foe.team.map(({species,moves,item,ability})=>({species,moves:[...moves],item,ability}));
  const advice=strategyPlan(team,sheet,four);
  assert.deepEqual(advice,fixture.advice);
  if(style==='keep')return four;
  if(name==='room')return advice.next;
  return weatherTest(team,four,style);
 });
 const agents=flip?""")
patch('return {trace:trace.decisions,',"""const markers=result.log.filter(l=>l.startsWith('|-weather|RainDance')||l.startsWith('|move|'+side)&&/\\|(Trick Room|Electro Shot)\\|/.test(l));
 return {markers,trace:trace.decisions,""")
s+=r"""
import {plan as strategyPlan} from '../strategy-preview/plan.mjs';
let trialSeed,fixture;
function weatherTest(team,four,arm){
 const source=team.findIndex(s=>key(s.ability)==='drizzle')+1;
 assert(source>0&&!four.includes(source));
 const slot=four.slice(0,2).findIndex(i=>team[i-1].moves.some(m=>key(m)==='electroshot'));
 assert(slot>=0);
 const next=four.slice();next[3]=source;
 if(arm==='lead')[next[1-slot],next[3]]=[next[3],next[1-slot]];
 return next;
}
{
 const shard=Number(process.env.PLAN_SHARD);
 const fixtures=json('research/strategy-preview/cases.json');
 const seen=new Set();
 all.room={sets:parseSheet(json(root+'dec24.json').find(f=>f.id===124)).team};
 all.rain={sets:past.find(f=>f.id===25).team};
 for(const [index,r] of fixtures.entries()){
  if(index%3!==shard)continue;
  fixture=r;
  const {name,foe,flip,seed}=r,f=field.test.find(x=>x.id===foe);
  assert(validateTeam(all[name].sets).ok);
  for(let i=0;i<=6;i++){
   trialSeed=i?seed+'|stress-seed|'+i:seed;
   const token=seedFrom(trialSeed).join();assert(!seen.has(token));seen.add(token);
   const run=style=>play(name,f,seed,flip,style,'holdout');
   const a=run('keep'),b=run('lead'),c=name==='rain'?run('rainBench'):null;
   if(!i){
    assert.equal(a.win,r.keep);assert.equal(a.opening.choice,r.choice);
    if(!c)assert.equal(b.win,r.trial);
   }
   assert.deepEqual(a.opp,b.opp);
   if(c){
    assert.deepEqual(a.opp,c.opp);
    assert.deepEqual(c.own.slice(0,2),a.own.slice(0,2));
    assert.deepEqual(c.own.slice().sort(),b.own.slice().sort());
   }else assert.deepEqual(b.own,r.advice.next.map(x=>x-1));
   const pack=x=>({win:x.win,own:x.own,markers:x.markers,choice:x.opening.choice});
   const row={name,seed,foe,flip,i,token,keep:pack(a),lead:pack(b),reserve:c?pack(c):null};
   fs.appendFileSync(out+'confirmation.jsonl',JSON.stringify(row)+'\n');
  }
 }
 save('confirmation-summary.json',{shard,total});
}
"""
p.write_text(s)
