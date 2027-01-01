"""Check the exact generated support predicate in isolation before battle runs."""
from pathlib import Path
import subprocess

s=Path('research/joint-plans/search.mjs').read_text()
predicate=s[s.index('function support(v)'):s.index('function ranked(')]
subprocess.run(['node','--input-type=module'],check=True,text=True,input=predicate+r"""
import assert from 'node:assert/strict';
const side=n=>({
  aliveCount:4,unrevealed:4-n,
  preview:Array.from({length:6},(_,i)=>({species:'species'+i,ability:'Pressure',moves:['Protect']})),
  mons:Array.from({length:n},(_,i)=>({active:i<2,hpPct:100,set:{ability:'Pressure'}}))
});
const game=()=>({turn:1,gameType:'doubles',request:{active:[{},{}]},me:side(4),opp:side(2)});
assert(support(game()));
for(const actor of ['me','opp'])for(let slot=0;slot<6;slot++){
 for(const ability of ['Illusion','illusion','Imposter']){
  const v=game();v[actor].preview[slot].ability=ability;
  assert(!support(v));
 }
 const v=game();v[actor].preview[slot].moves.push('Transform');
 assert(!support(v));
}
const forced=game();forced.request.forceSwitch=[true,false];assert(!support(forced));
console.log('50 eligibility checks passed');
""")
