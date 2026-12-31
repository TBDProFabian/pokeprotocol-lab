from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text().split('let record,forced;')[0]
def edit(a,b):
 global s
 assert s.count(a)==1,a
 s=s.replace(a,b)
edit(" const agents=flip?", """ if(arm==='swap')alter(us,four=>{const i=four.indexOf(3);assert(i===0||i===1);[four[i],four[2]]=[four[2],four[i]];return four;});
 const agents=flip?""")
edit('assert.equal(c,record.base);','''if(arm==='swap')return c;
   assert.equal(c,record.base);
   if(arm==='veil'){
    const pair=record.choice.split(', ');
    pair[record.own.indexOf(0)]='move 3 mega';
    return pair.join(', ');
   }''')
edit('return forced?record.choice:c;', "return arm==='active'?record.choice:c;")
edit('return {trace:trace.decisions,','''const t2=result.log.indexOf('|turn|2');
 const veil=result.log.slice(0,t2<0?undefined:t2).some(l=>l.startsWith('|-sidestart|'+side)&&/Aurora Veil/i.test(l));
 return {veil,trace:trace.decisions,''')
s+="""
let record,arm;
const rows=[];
for(record of holdoutRecords.filter(r=>r.name==='g1_4')){
 const {name,seed,side,foe,own,opp}=record;
 function run(a){
  arm=a;
  const r=play(name,field.test.find(x=>x.id===foe),seed,side==='p2','native','off');
  const expected=own.slice();
  if(a==='swap'){const i=own.indexOf(2);[expected[i],expected[2]]=[expected[2],expected[i]];}
  assert.deepEqual(r.own,expected);assert.deepEqual(r.opp,opp);
  if(a==='active'){assert.equal(hash(JSON.stringify(r.events)),record.hash);assert.equal(r.win,record.win);}
  return r;
 }
 const leads=own.slice(0,2);
 const active=run('active');
 const row={seed,foe,own,active:active.win};
 if(leads.includes(0)){
  const r=run('veil');row.veil=r.win;row.activated=r.veil;
 }
 if(leads.includes(2)){
  row.base=record.base===record.choice?active.win:run('base').win;
  row.swap=run('swap').win;
 }
 rows.push(row);fs.appendFileSync(out+'lead.jsonl',JSON.stringify(row)+'\\n');
}
assert.equal(rows.length,200);
for(const [a,b,n] of [['base','swap',189],['active','veil',61]]){
 const r=rows.filter(x=>b in x);assert.equal(r.length,n);
 log('effect',{a,b,n,wins:r.filter(x=>x[a]).length,trial:r.filter(x=>x[b]).length,rescue:r.filter(x=>!x[a]&&x[b]).length,loss:r.filter(x=>x[a]&&!x[b]).length,activated:r.filter(x=>x.activated).length});
}
"""
p.write_text(s)
