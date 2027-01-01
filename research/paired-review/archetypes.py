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
change(' const agents=flip?',""" if(style==='pair')alter(us,four=>{
  const target=name==='bossTest'?[1,2]:[1,4];
  assert(target.every(i=>four.includes(i)));
  return [...target,...four.filter(i=>!target.includes(i))];
 });
 const agents=flip?""")
s+=r"""
{
 const panel=field.test.filter((_,i)=>i%6===0);
 assert.equal(panel.length,12);
 const sections=[];
 for(const name of ['bossTest','roomTest']){
  const bossMode=name==='bossTest';
  const sets=bossMode?importTeam(read('arena/commander-20261217.txt')):
   parseSheet(json(root+'dec24.json').find(f=>f.id===124)).team;
  assert(validateTeam(sets).ok&&fingerprint(sets));
  assert.deepEqual(sets.map(base),bossMode?['Dondozo','Tatsugiri','Rillaboom','Gholdengo','Glimmora','Gliscor']:
   ['Hatterene','Mawile','Araquanid','Indeedee','Mudsdale','Torkoal']);
  all[name]={sets};
  const target=bossMode?[0,1]:[0,3],rows=[];
  for(const f of panel)for(const flip of [false,true]){
   const seed='archetype-check-1|'+f.id+'|'+Number(flip);
   const run=style=>play(name,f,seed,flip,style,'holdout');
   const a=run('native');
   const brought=target.every(n=>a.own.includes(n)),led=target.every(n=>a.own.slice(0,2).includes(n));
   const b=brought&&!led?run('pair'):a;
   assert.deepEqual(a.opp,b.opp);assert.deepEqual(a.own.slice().sort(),b.own.slice().sort());
   if(b!==a)assert.deepEqual(b.own.slice(0,2),target);
   const pack=x=>({win:x.win,own:x.own,mechanics:x.mechanics,declined:x.opening.declined,reason:x.opening.reason,choice:x.opening.choice});
   const row={name,foe:f.id,flip,brought,led,normal:pack(a),paired:pack(b)};
   fs.appendFileSync(out+name+'.jsonl',JSON.stringify(row)+'\n');rows.push(row);
  }
  assert.equal(rows.length,24);
  sections.push({name,games:total.games,attempts:total.attempts});
  save(name+'-complete.json',sections.at(-1));
 }
 save('archetypes.json',sections);
}
"""
p.write_text(s)
