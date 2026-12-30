"""Build an isolated variant from the archived experiment, leaving it untouched."""
from pathlib import Path
here=Path(__file__).parent
def patch(name,changes):
    s=(here.parent/'support-potential'/name).read_text()
    for a,b in changes:
        assert s.count(a)==1,a
        s=s.replace(a,b)
    (here/name).write_text(s)
patch('search.mjs',[
('// Public-only turn-one comparison. Both scoring arms see identical branches.',"""import {select} from './select.mjs';
// Cache shared cells. Each policy sees exactly four choices × 48 cells."""),
("from './value.mjs'","from '../support-potential/value.mjs'"),
(' const ours=[...new Set([baseline,...ranked(v,dex,4)])].slice(0,4);',''),
(' const scores=',""" const model=buildModel(v,dex);model.positionWeight=POSITION_WEIGHT;
 const full=new HeuristicPlayer(dex,{temperature:0,pruneTo:Infinity}).rank(model,slotActions(v)).map(({joint})=>({joint,choice:encodeJoint(joint)}));
 const portfolio=select(baseline,ranked(v,dex,Infinity),full,p.legal,p.me.conditions,p.field.weather);
 const ours=[...new Set([...portfolio.original,...portfolio.trial])];
 const scores="""),
('const rank=field=>ours.slice','const rank=list=>list.slice'),
('scores[baseline],c,field)',"scores[baseline],c,'support')"),
("control=rank('role'),supportRanks=rank('support')","control=rank(portfolio.original),supportRanks=rank(portfolio.trial)"),
("return {reason:alternative?'support-consensus':controlAlternative?'role-only-consensus'","return {portfolio,reason:alternative?'trial-consensus':controlAlternative?'original-consensus'")])
patch('audit.mjs',[("from './value.mjs'","from '../support-potential/value.mjs'"),('reports/support-potential/audit.json','reports/joint-plans/audit.json'),("'reports/support-potential'","'reports/joint-plans'")])
patch('run.mjs',[('reports/support-potential/','reports/joint-plans/'),('research/support-potential/search.mjs','research/joint-plans/search.mjs'),("runnerSha256:sha('research/support-potential/run.mjs')","selectorSha256:sha('research/joint-plans/select.mjs'),runnerSha256:sha('research/joint-plans/run.mjs')"),('pokeprotocol.support-potential-exposed','pokeprotocol.joint-plans-exposed'),('const passed=','''assert.equal(valid.length,12);
const coverage={};
for(const {details:d} of valid){
 for(const [goal,counts] of Object.entries(d.portfolio.stages)){
  const bucket=coverage[goal]??={};
  for(const [stage,n] of Object.entries(counts))bucket[stage]=(bucket[stage]??0)+Number(n>0);
 }
 for(const list of [d.portfolio.original,d.portfolio.trial]){
  assert.equal(new Set(list).size,4);
  for(const choice of list)assert.equal(d.traces.filter(t=>t.choice===choice).length,48);
 }
}
comparison.coverage=coverage;
comparison.cellsPerArm=valid.length*192;
comparison.replacements=valid.filter(s=>s.details.portfolio.reason).length;
assert.equal(comparison.branches,comparison.cellsPerArm+48*comparison.replacements);
const passed='''),('Both arms use dependency-aware role valuation','Both arms use identical support scoring with different shortlists')])
