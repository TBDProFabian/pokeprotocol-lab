"""Generate an isolated runner after paired-review/build.py."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
def patch(old,new):
    global s
    assert s.count(old)==1
    s=s.replace(old,new)
patch(' const agents=flip?', """ const publicSix=foe.team.map(({species,moves,item,ability})=>({species,moves:[...moves],item,ability}));
 alter(us,four=>{
  recommendation=strategyPlan(team,publicSix,four);
  return style==='strategy'?recommendation.next:four;
 });
 const agents=flip?""")
patch('return {trace:trace.decisions,',"""const firstTurn=result.log.slice(0,result.log.indexOf('|turn|2')<0?undefined:result.log.indexOf('|turn|2'));
 const markers=firstTurn.filter(l=>l.startsWith('|move|'+side)||l.startsWith('|-fieldstart|')||l.startsWith('|-weather|')||l.startsWith('|-activate|'+side));
 return {markers,trace:trace.decisions,""")
s+=r"""
import {plan as strategyPlan} from '../strategy-preview/plan.mjs';
let recommendation;
{
 const shard=Number(process.env.PLAN_SHARD);
 assert([0,1,2,3].includes(shard));
 const unseen=field.test.filter((_,i)=>i%6!==0);
 assert.equal(unseen.length,56);
 const teams={
  room:parseSheet(json(root+'dec24.json').find(f=>f.id===124)).team,
  rain:past.find(f=>f.id===25).team,
  sand:past.find(f=>f.id===23).team,
  psychic:past.find(f=>f.id===19).team,
  commander:importTeam(read('arena/commander-20261217.txt'))
 };
 const cases=[];
 for(const [name,sets] of Object.entries(teams)){
  assert(validateTeam(sets).ok&&fingerprint(sets),name);
  all[name]={sets};
  const candidates=unseen.filter(f=>keySix(f)!==keySix({team:sets}));
  const panel=name==='room'?candidates:Array.from({length:12},(_,i)=>candidates[Math.floor(i*candidates.length/12)]);
  for(const [n,f] of panel.entries()){
   if(n%4!==shard)continue;
   for(const flip of [false,true]){
    const seed='strategy-preview-v1|'+name+'|'+f.id+'|'+Number(flip);
    function run(style){
     recommendation=null;
     const result=play(name,f,seed,flip,style,'holdout');
     assert(recommendation);
     return {result,advice:recommendation};
    }
    const {result:a,advice}=run('native');
    assert.deepEqual(a.own,advice.original.map(i=>i-1));
    let b=a;
    if(advice.changed){
     const other=run('strategy');
     assert.deepEqual(other.advice,advice);
     b=other.result;
     assert.deepEqual(a.opp,b.opp);
     assert.deepEqual(b.own,advice.next.map(i=>i-1));
    }
    const pack=x=>({win:x.win,choice:x.opening.choice,reason:x.opening.reason,declined:x.opening.declined,markers:x.markers});
    const row={name,foe:f.id,event:f.event,flip,seed,advice,keep:pack(a),trial:pack(b)};
    cases.push(row);fs.appendFileSync(out+'strategy.jsonl',JSON.stringify(row)+'\n');
   }
  }
  log('strategy-progress',{shard,name,count:cases.length});
 }
 assert.equal(cases.length,52);
 assert.equal(total.games,cases.length+cases.filter(r=>r.advice.changed).length);
 save('strategy-summary.json',{shard,total});
}
"""
p.write_text(s)
