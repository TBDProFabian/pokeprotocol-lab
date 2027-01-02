"""Inject an isolated observer after frozen opening replay. Do not patch production."""
from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('const pairs=[];')[0]
def patch(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new)
patch("seed,keepLog:true","seed:rollSeed,keepLog:true")
patch("result.seed===seed","result.seed===rollSeed")
patch(' const trace=tracePlayers',""" const preserve=us.player.choose.bind(us.player);
 us.player.choose=(v,ctx)=>{
  const baseChoice=preserve(v,ctx);
  if(v.turn===1||v.request.forceSwitch||!v.request.active||v.request.wait)return baseChoice;
  if(skipAnalysis&&v.turn!==lessonProbe?.turn)return baseChoice;
  const candidate=options(v,dex,baseChoice,profile);
  const row={turn:v.turn,base:baseChoice,...candidate};
  if(lessonProbe&&lessonProbe.turn===v.turn){
   assert.equal(lessonProbe.base,baseChoice);assert.equal(lessonProbe.choice,row.choice);
   didProbe=true;
   return row.choice;
  }
  decisions.push(row);
  return applyDecision(row);
 };
 const trace=tracePlayers""")
s+="""\nimport {options} from '../learning-pilot/policy.mjs';
import {partition,reflect,validate,decide,reassess} from '../learning-pilot/memory.mjs';
"""
s+=Path('research/learning-pilot/ablation.js').read_text()
p.write_text(s)
