from pathlib import Path
src=Path('research/offline/run.mjs')
s=src.read_text()
def patch(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
patch("const mode=process.argv[2],date=process.argv[3];","""import {attach,stats,memory} from '../froslass-active/active.mjs';
const mode='froslass',date='2026-12-30';
assert(!process.argv[2]&&!process.env.POKEPROTOCOL_WEEKEND_CHALLENGER);""")
patch("const out='reports/offline/'+mode+'/';","const out='reports/froslass-active/';")
patch("const december=diagnostic||!!registered;","assert(!registered&&!diagnostic);const december=true;")
patch("if(weekend){\n field=weekendField","if(mode==='froslass'){\n field=weekendField")
patch("sourceHash:weekend?WEEKEND_DIGEST:hash(JSON.stringify(raw))","sourceHash:WEEKEND_DIGEST")
patch("const pre=review(paste,records,date);","const pre=review(paste,records,date);")
patch("if(!weekend&&!boss&&!solar)enter('reviewed',importTeam(read(root+'m6.txt')),'control');","")
patch("queen-dec24-v2:","fresh-froslass-active-20261230:")
patch("if(weekend){\n const seed=importTeam","if(mode==='froslass'){\n for(let i=0;i<6;i++)breed('control','g1_'+i,true);\n}else if(weekend){\n const seed=importTeam")
a=s.index(' if(solar){\n  for(let i=0;i<4;i++)');b=s.index(" log('admission'",a)
s=s[:a]+s[b:]
patch("function play(name,foe,seed,flip,style){","function play(name,foe,seed,flip,style,label){")
patch(" const trace=tracePlayers"," const opening=attach(us.player,dex,['screen','offspring'].includes(label));\n const trace=tracePlayers")
patch("return {name,seed,side,style,foe:foe.id","return {opening:opening(),name,seed,side,style,foe:foe.id")
assert s.count('play(name,foe,seed,flip,style);')==2
s=s.replace('play(name,foe,seed,flip,style);','play(name,foe,seed,flip,style,label);')
patch("  const foe=opponents", "  if(i%5===0)log('progress',{label,i,count,stats});\n  const foe=opponents")
patch("const parents=first.filter(n=>","const parents=first.filter(n=>n!=='control'&&")
patch("const final=['control'", "save('memory.json',memory());\nconst final=['control'")
patch("policy:'heuristic'","policy:'froslass-active-v1'")
patch("log('finish',","save('active.json',{stats,certified:false,live:false});log('tools',stats);log('finish',")
src.with_name('froslass-active.mjs').write_text(s)
# Align summation order with the independent observer for six-decimal rounding.
search=Path('research/joint-plans/search.mjs')
s=search.read_text()
patch('for(const enemy of enemies)for','for(const enemy of enemies.slice().sort())for')
# Bench replacements can enter any simulated branch. Check all public sets first.
patch("s.preview.length===6&&", "s.preview.length===6&&s.preview.every(x=>!['illusion','imposter'].includes(String(x.ability).toLowerCase())&&!x.moves.some(m=>String(m).toLowerCase()==='transform'))&&")
# Never score a tree whose public state differs from the actual opening.
patch("if(stable(projection(buildView(b,p.side,assume)))!==stable(p))throw Error('public-root-mismatch '+plan.id);",
"""const rebuilt=projection(buildView(b,p.side,assume));
   if(stable(rebuilt)!==stable(p)){
    const fields=[];
    function diff(a,b,path){
     if(stable(a)===stable(b))return;
     if(a&&b&&typeof a==='object'&&typeof b==='object'){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],path+'.'+k);
     }else fields.push({path,a,b});
    }
    diff(p,rebuilt,'root');
    return {reason:'unsupported-opening',alternative:null,controlAlternative:null,root,declined:{plan:plan.id,fields}};
   }""")
patch("throw Error('sample root mismatch');","return {reason:'unsupported-opening',alternative:null,controlAlternative:null,root,declined:{plan:plan.id,sample:true}};")
search.write_text(s)
# Reproduce the exact failure in a separate process before scoring.
src=src.with_name('froslass-active.mjs')
s=src.read_text()
patch("const out='reports/froslass-active/';","const probe=process.env.REPLAY_77;const out='reports/froslass-active/'+(probe?probe+'/':'');")
patch('if(!evidence.valid&&weekend)',"""if(!evidence.valid){
  save('failure.json',{name,seed,side,foe:foe.id,decisions:trace.decisions,evidence:result.evidence,events:result.log});
  if(probe==='before'&&evidence.rejected===1&&evidence.recovered===1&&evidence.attempts===19){
   log('reproduced',{rejected:result.evidence.events.filter(x=>x.accepted===false||x.kind==='rejected'),imprison:result.log.filter(x=>/imprison/i.test(x))});
   process.exit(0);
  }
 }
 if(!evidence.valid)""")
patch('const first=stage(', """if(probe){
 const foe=training[38];assert.equal(foe.id,1025);
 const r=play('control',foe,plan.schedule['master-md-v1|froslass|screen|77'].seed,true,'native','screen');
 assert.equal(probe,'after','Original failure did not reproduce');
 save('validated.json',r);log('probe-pass',r.evidence);process.exit(0);
}
const first=stage(""")
patch('   rows.push(r);',"""   fs.appendFileSync(out+'checkpoint.jsonl',JSON.stringify({label,i,...r})+'\\n');
   rows.push(r);""")
src.write_text(s)
