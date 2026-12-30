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
search.write_text(s)
