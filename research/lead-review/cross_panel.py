"""Cross-panel check with one paired game per side, matching the first 136 original seeds."""
from pathlib import Path
p=Path("research/offline/factorial.mjs")
s=p.read_text()
loop='for(const [k,foe] of fresh.entries())if(!excluded.includes(k))for(const flip of [false,true]){'
assert s.count(loop)==2
setup,_,test=s.split(loop)
assert "const seed='factorial-v2|'" in test
s=setup+"""
assert.equal(auditHash('sha256').update(fs.readFileSync(out+'field.json')).digest('hex'),'953cff9f17ae2cc96812a36289683b25d97b7cfd734a3fd07f42c2fe629ae496');
assert.equal(field.test.length,68);
assert.equal(new Set([...fresh,...field.test].map(keySix)).size,155);
assert(!field.test.some(f=>unsupportedSheet(f.team)));
for(const n of ['g1_0','g1_1'])assert(!unsupportedSheet(all[n].sets));
for(const [k,foe] of field.test.entries())for(const flip of [false,true]){
 const seed='master-md-v1|froslass|holdout|'+(2*k+Number(flip));
 assert.equal(plan.schedule[seed].seed,seed);
 for(const name of ['g1_0','g1_1']){
"""+test.split("for(const name of ['g1_4','g1_0','g1_1']){")[1]
assert s.count("append('factorial',{name,k,seed,off,on})")==1
s=s.replace("append('factorial',{name,k,seed,off,on})","append('cross-panel',{name,k,foe:foe.id,seed,off,on})")
assert s.count('assert.equal(count,510);')==1
p.with_name('cross-panel.mjs').write_text(s.replace('assert.equal(count,510);','assert.equal(count,272);'))
