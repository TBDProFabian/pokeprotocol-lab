"""Case 55 only. Paired counterfactuals, never a general agent policy."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
for old,new in [('seed,keepLog:true','seed:caseSeed,keepLog:true'),
                ('result.seed===seed','result.seed===caseSeed'),
                (' const trace=tracePlayers',""" const original=us.player.choose.bind(us.player);
 us.player.choose=(view,ctx)=>{
  const c=original(view,ctx);
  if(view.turn===3&&!view.request.forceSwitch&&/^switch 4, *switch 3$/.test(c)){
   reached=true;
   return alternative||c;
  }
  return c;
 };
 const trace=tracePlayers""")]:
    assert s.count(old)==1
    s=s.replace(old,new)
s+=r"""
import {gunzipSync} from 'node:zlib';
const fixture=JSON.parse(gunzipSync(Buffer.from(read('research/paired-review/holdout.b64'),'base64')))[111];
assert.equal(fixture.foe,1083);assert.equal(fixture.side,'p2');
let reached,alternative,caseSeed;
const seenTokens=new Set(),results=[];
function simulate(arm){
 reached=false;alternative=arm;
 const x=play(fixture.name,field.test.find(f=>f.id===fixture.foe),fixture.seed,true,'native','holdout');
 assert.deepEqual(x.own,fixture.own);assert.deepEqual(x.opp,fixture.opp);
 return x;
}
for(let i=0;i<=24;i++){
 caseSeed=fixture.seed+(i?'|switch-v1|'+i:'');
 const token=seedFrom(caseSeed).join();assert(!seenTokens.has(token));seenTokens.add(token);
 const a=simulate(null);
 if(!i){assert.equal(hash(JSON.stringify(a.events)),fixture.hash);assert(reached);}
 const prefix=x=>x.events.slice(0,x.events.indexOf('|turn|3'));
 const eligible=reached&&prefix(a).some(l=>l.startsWith('|move|p1a: Blaziken|Flare Blitz|'))&&
 prefix(a).some(l=>l.startsWith('|move|p2b: Sneasler|Protect|'));
 const row={i,eligible,base:a.win};
 if(eligible){
  for(const [label,action] of [['fight','switch 4, move 3 1'],['reverse','switch 3, switch 4']]){
   const b=simulate(action);assert(reached);
   assert.deepEqual(prefix(a),prefix(b));
   const foeMove=x=>x.trace.filter(t=>t.side==='p1'&&t.request==='move')[2]?.choice;
   assert(foeMove(a));assert.equal(foeMove(a),foeMove(b));
   row[label]=b.win;
   if(!i)save(label+'.json',b.events);
  }
 }
 results.push(row);
}
assert(results[0].eligible);
save('switch-check.json',results);log('case-result',{total,eligible:results.filter(x=>x.eligible).length});
"""
p.write_text(s)
