"""Apply the same second-turn comparison after active opening evaluation."""
from pathlib import Path
p=Path('research/offline/transfer.mjs')
s=p.read_text()
def edit(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new)
edit("for(const name of ['g1_0','g1_1'])", """const replayAnchor=[];
assert.equal(auditHash('sha256').update(fs.readFileSync(out+'probe-field.json')).digest('hex'),'e9e54ed401e419aefa131f175222c709b9a91cf55ff12e8c9c91eafa715ed8e2');
for(const name of ['g1_4','g1_0','g1_1'])""")
edit("const seed='transfer-v1|'", "const seed=(name==='g1_4'?'froslass-probe-1|':'transfer-v1|')")
edit("seed,flip,'native','off'", "seed,flip,'native','probe'")
edit("  assert(applied);","""  assert(applied);
  assert.equal(r.opening.root,trial.opening.root);
  assert.equal(r.opening.choice,trial.opening.choice);""")
edit(" fs.appendFileSync(out+'transfer.jsonl',JSON.stringify({name,k,seed,reference,", """ if(name==='g1_4'){
  replayAnchor.push([seed,r.own,r.opp,r.opening.choice,r.win]);
  if(replayAnchor.length===170)assert.equal(auditHash('sha256').update(JSON.stringify(replayAnchor)).digest('hex'),'0a622afbf2ca1d55b51ccfdcbf4a654a9f7dd07c5f0e4a63d919613ed4a56b08');
 }
 fs.appendFileSync(out+'active-transfer.jsonl',JSON.stringify({name,k,seed,reference,own:r.own,opp:r.opp,base:r.opening.base,opening:r.opening.choice,""")
edit('assert.equal(count,340);','assert.equal(replayAnchor.length,170);assert.equal(count,510);')
p.with_name('active-transfer.mjs').write_text(s)
