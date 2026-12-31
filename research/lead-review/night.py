from pathlib import Path
p=Path('research/offline/paired-review.mjs')
s=p.read_text()
assert s.count('return {veil,trace:')==1
p.write_text(s.replace('return {veil,trace:',"""if(arm==='veil')fs.appendFileSync(out+'weather.jsonl',JSON.stringify({seed,side,veil,turn:result.log.slice(0,t2<0?undefined:t2)})+'\\n');
 return {veil,trace:"""))
q=Path('research/offline/froslass-active.mjs')
s=q.read_text().split('function stage(label')[0]
assert s.count(' const agents=flip?')==1
s=s.replace(' const agents=flip?',""" if(style==='substitute')alter(us,four=>{
  const i=four.indexOf(3);assert(i===0||i===1);
  [four[i],four[2]]=[four[2],four[i]];return four;
 });
 const agents=flip?""")
s+=r"""
const examples=[[1056,0,2,3,0],[1056,0,2,4,1],[1057,1,2,4,0],[1057,1,2,3,0],[1058,2,5,0,0],[1058,2,5,0,-1],[1059,1,2,0,0],[1059,1,2,0,0],[1060,0,2,3,-1],[1060,1,2,3,-1],[1061,2,5,3,-1],[1061,1,2,4,0],[1062,1,2,3,0],[1062,2,3,4,0],[1063,2,5,1,0],[1063,2,5,1,0],[1064,2,5,0,0],[1064,2,5,0,1],[1065,1,2,3,0],[1065,1,2,3,0],[1066,1,2,3,-1],[1066,1,2,3,-1],[1067,1,2,3,1],[1067,1,2,3,-1],[1068,0,2,3,0],[1068,0,2,3,1],[1069,1,2,3,-1],[1069,2,5,3,0],[1070,0,2,1,0],[1070,0,2,4,-1],[1071,1,2,3,1],[1071,0,2,3,-1],[1072,2,5,0,0],[1072,2,5,1,0],[1073,1,2,3,0],[1073,1,2,3,0],[1074,0,2,3,0],[1074,1,2,3,-1],[1075,1,2,3,0],[1075,1,2,3,0],[1076,2,5,3,0],[1076,1,2,3,0],[1077,0,2,3,0],[1077,0,2,3,0],[1078,1,2,3,0],[1078,1,2,3,0],[1079,1,2,3,0],[1079,2,5,0,0],[1080,0,2,1,0],[1080,0,2,3,0],[1081,2,5,0,1],[1081,2,5,3,0],[1082,0,2,3,0],[1082,0,2,3,0],[1083,2,5,3,0],[1083,0,2,3,1],[1084,0,2,1,0],[1084,0,2,1,0],[1085,2,5,3,-1],[1085,0,2,3,1],[1086,2,5,1,0],[1086,2,5,1,1],[1088,1,2,3,1],[1088,1,2,3,1],[1089,1,2,3,0],[1089,1,2,3,-1],[1090,0,2,1,-1],[1090,0,2,4,0],[1091,0,2,4,0],[1091,0,2,4,-1],[1092,2,5,3,0],[1092,2,5,3,1],[1093,1,2,3,0],[1093,1,2,3,1],[1094,1,2,4,1],[1094,1,2,3,0],[1095,2,5,3,-1],[1095,2,5,3,0],[1096,1,2,3,0],[1096,1,2,3,0],[1097,1,2,3,0],[1097,1,2,3,0],[1098,0,2,4,0],[1099,2,3,0,0],[1099,2,3,0,-1],[1100,0,2,3,1],[1100,0,2,3,0],[1101,2,5,1,0],[1101,2,5,1,-1],[1102,2,5,0,0],[1102,2,5,0,0],[1103,0,2,4,0],[1104,1,2,0,0],[1104,1,2,0,-1],[1105,1,2,3,0],[1105,1,2,3,0],[1106,1,2,3,-1],[1106,1,2,3,0],[1107,0,2,4,-1],[1107,0,2,4,0],[1108,0,2,3,0],[1108,0,2,3,0],[1109,1,2,3,0],[1109,1,2,3,0],[1110,0,2,1,0],[1110,0,2,1,-1],[1111,1,2,4,0],[1111,1,2,4,0],[1112,1,2,3,-1],[1112,1,2,3,-1],[1113,0,2,3,0],[1113,0,2,3,1],[1114,1,2,3,0],[1114,1,2,3,0],[1115,1,2,3,0],[1115,1,2,0,1],[1116,1,2,4,0],[1116,1,2,4,-1],[1118,1,2,0,0],[1118,1,2,0,0],[1119,1,2,4,0],[1119,1,2,4,-1],[1120,1,2,3,1],[1120,1,2,3,1],[1121,1,2,3,1],[1121,1,2,3,-1],[1122,2,5,1,0],[1122,2,5,1,0],[1123,1,2,3,1],[1123,1,2,4,0],[1056,0,2,4,-1],[1056,0,2,3,0],[1057,1,2,3,1],[1057,1,2,3,-1],[1058,2,5,0,0],[1058,2,5,0,-1],[1059,1,2,0,0],[1059,1,2,0,0],[1060,2,5,3,-1],[1060,1,2,3,0],[1061,2,5,3,-1],[1061,1,2,4,0],[1062,1,2,3,-1],[1062,1,2,3,-1],[1063,2,5,3,0],[1063,2,5,3,0],[1064,2,5,0,0],[1064,2,5,0,-1],[1065,1,2,3,-1],[1065,1,2,3,0],[1066,1,2,3,0],[1066,1,2,3,-1],[1067,1,2,4,0],[1067,1,2,3,-1],[1068,0,2,3,-1],[1068,0,2,3,1],[1069,1,2,4,-1],[1069,2,5,3,0],[1070,0,2,4,-1],[1070,0,2,4,0],[1071,1,2,3,1],[1071,1,2,3,0],[1072,2,5,0,0],[1072,2,5,0,0],[1073,1,2,3,0],[1073,1,2,3,0],[1074,0,2,3,0],[1074,0,2,3,0],[1075,1,2,3,1],[1075,2,5,3,0],[1076,1,2,3,0],[1076,2,5,3,0],[1077,0,2,3,1],[1078,1,2,3,-1],[1078,1,2,3,0],[1079,1,2,3,0],[1079,1,2,3,0],[1080,0,2,3,0],[1080,0,2,3,0],[1081,2,5,1,1],[1081,2,5,0,0],[1082,0,2,3,0],[1082,0,2,3,1],[1083,0,2,3,0],[1083,0,2,3,0],[1085,0,2,3,0],[1085,0,2,3,0],[1086,2,5,1,1],[1086,2,5,1,-1]];
assert.equal(examples.length,189);
const seenSix=new Set([...field.train,...field.select,...field.test].map(keySix));
const candidates=[...past,...['dec24.json','dec24-final.json'].flatMap(x=>json(root+x).map(parseSheet))];
const fresh=candidates.filter(f=>{
 if(!f.valid||seenSix.has(keySix(f)))return false;
 seenSix.add(keySix(f));return true;
});
assert(fresh.length>0);
save('probe-field.json',fresh);
log('panel',{count:fresh.length});
function vote(foe,own){
 const i=own.slice(0,2).indexOf(2);
 if(i<0)return false;
 const votes=new Map();
 for(const [id,a,b,c,delta] of examples){
  if((a===2?b:a)!==own[1-i]||c!==own[2])continue;
  const other=field.test.find(f=>f.id===id);
  if(other.team.filter(x=>foe.team.some(y=>x.species===y.species)).length<2)continue;
  if(!votes.has(id))votes.set(id,[]);
  votes.get(id).push(delta);
 }
 return votes.size>=3&&[...votes.values()].reduce((s,v)=>s+v.reduce((a,b)=>a+b,0)/v.length,0)>1e-8;
}
const excluded=fresh.map((f,k)=>f.team.some(s=>['Illusion','Imposter'].includes(s.ability)||s.moves.includes('Transform'))?k:-1).filter(k=>k>=0);
assert.deepEqual(excluded,[7,68]);
save('quarantine.json',{excluded,reason:'unsupported illusion/transform role state',total:fresh.length});
for(const [k,foe] of fresh.entries())if(!excluded.includes(k))for(const flip of [false,true]){
 const seed='froslass-probe-1|'+k+'|'+Number(flip);
 const run=style=>play('g1_4',foe,seed,flip,style,'probe');
 const a=run('native'),use=vote(foe,a.own);
 const b=use?run('substitute'):a;
 const expected=a.own.slice();
 if(use){const i=expected.indexOf(2);[expected[i],expected[2]]=[expected[2],expected[i]];}
 assert.deepEqual(b.own,expected);assert.deepEqual(a.opp,b.opp);
 const row={k,seed,own:a.own,opp:a.opp,use,active:a.win,trial:b.win,choice:a.opening.choice,trialChoice:b.opening.choice};
 fs.appendFileSync(out+'probe.jsonl',JSON.stringify(row)+'\n');
}
assert.equal(fs.readFileSync(out+'probe.jsonl','utf8').trim().split('\n').length,170);
log('probe-complete',stats);
"""
q.with_name('probe.mjs').write_text(s)
