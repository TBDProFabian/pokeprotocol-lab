"""Offline-only changes to generated files. Keep both original root assertions."""
from pathlib import Path
p=Path('research/joint-plans/search.mjs')
s=p.read_text()
def edit(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new)
edit("function support(v){","""export function unsupportedSheet(sets){
 return sets.some(s=>['illusion','imposter'].includes(s.ability.toLowerCase()) ||
   s.moves.some(m=>m.toLowerCase()==='transform'));
}
function support(v){
 if([v.me,v.opp].some(side=>unsupportedSheet(side.preview)))return false;""")
edit("   const b=construct(p,plan,root+':role:'+plan.id+':initial');","""   // Resample only the public opening, before any action or payoff is evaluated.
   // Bind each seed to the same matching world for every joint choice.
   const matched=new Map();
   function exact(seed){
    if(matched.has(seed))return construct(p,plan,matched.get(seed));
    let first;
    for(let i=0;i<32;i++){
     const token=i===0?seed:seed+':public:'+i;
     const battle=construct(p,plan,token);
     const actual=projection(buildView(battle,p.side,assume));
     if(stable(actual)===stable(p)){
      matched.set(seed,token);
      if(i)console.log('matched-public',root,plan.id,i,first);
      return battle;
     }
     if(!i)first=Object.keys(p).filter(k=>stable(p[k])!==stable(actual[k]));
     battle.destroy();
    }
    throw Error('unmatched public state '+plan.id+' '+first);
   }
   const b=exact(root+':role:'+plan.id+':initial');""")
edit('const sim=construct(p,plan,seed);','const sim=exact(seed);')
assert 'public-root-mismatch' in s and 'sample root mismatch' in s
p.write_text(s)
p=Path('research/offline/probe.mjs')
s=p.read_text()
edit("const excluded=fresh.map((f,k)=>f.team.some(s=>['Illusion','Imposter'].includes(s.ability)||s.moves.includes('Transform'))?k:-1)", """import {unsupportedSheet} from '../joint-plans/search.mjs';
import {createHash as auditHash} from 'node:crypto';
for(const ability of ['Illusion','illusion','Imposter'])assert(unsupportedSheet([{ability,moves:[]}]));
assert(unsupportedSheet([{ability:'Limber',moves:['Transform']}]));
assert(!unsupportedSheet([{ability:'Trace',moves:['Protect']}]));
const excluded=fresh.map((f,k)=>unsupportedSheet(f.team)?k:-1)""")
edit("log('probe-complete',stats);","""const prefix=fs.readFileSync(out+'probe.jsonl','utf8').split('\\n').slice(0,68).join('\\n')+'\\n';
assert.equal(auditHash('sha256').update(prefix).digest('hex'),'114242c9b8ac492db14abc8dabd38726edee70f6e7e57afa21e495a42d462087');
log('probe-complete',stats);""")
p.write_text(s)
