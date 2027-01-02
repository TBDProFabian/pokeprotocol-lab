let decisions,skipAnalysis,lessonProbe,didProbe,applyDecision;
forced=true;
const panelRecords=holdoutRecords.filter(r=>r.name==='g1_4');
const pilotSplit=partition(field.test);
assert.equal(panelRecords.length,200);
const writeRow=(path,row)=>fs.appendFileSync(out+path+'.jsonl',JSON.stringify(row)+'\n');
function runPolicy(row,mode,bank=[],target=null){
 record=row;decisions=[];lessonProbe=target;didProbe=false;skipAnalysis=!!target;
 applyDecision=d=>{
  const decision=decide(d,mode,bank);
  Object.assign(d,decision);return decision.pick;
 };
 const {name,seed,foe,side,own,opp}=row;
 const r=play(name,field.test.find(f=>f.id===foe),seed,side==='p2','native','off');
 assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
 if(target)assert(didProbe);
 else if(mode==='A'){
  assert.equal(hash(JSON.stringify(r.events)),row.hash);assert.equal(r.win,row.win);
 }
 return {...r,decisions};
}
function learnStage(stage){
 const samples=[];
 for(const row of panelRecords.filter(r=>pilotSplit[stage].includes(r.foe))){
  const a=runPolicy(row,'A');
  const selected=[];
  for(const d of a.decisions.filter(d=>d.kind).sort((x,y)=>Number(y.prefer)-Number(x.prefer)||x.turn-y.turn)){
   if(selected.some(x=>x.kind===d.kind&&x.phase===d.phase))continue;
   selected.push(d);if(selected.length===3)break;
  }
  for(const d of selected){
   const b=runPolicy(row,'A',[],d);
   const prefix=x=>x.events.slice(0,x.events.indexOf('|turn|'+d.turn));
   assert.deepEqual(prefix(a),prefix(b));
   const enemy=x=>x.trace.filter(t=>t.side!==row.side&&t.request==='move').find(t=>t.turn===d.turn)?.choice;
   assert.equal(enemy(a),enemy(b));
   const item={stage,seed:row.seed,foe:row.foe,...d,baseWin:a.win,trial:b.win};
   samples.push(item);writeRow('reflection',item);
  }
 }
 log(stage,{samples:samples.length,total});return samples;
}
save('partition.json',pilotSplit);
const hypotheses=reflect(learnStage('train'));
save('hypotheses.json',hypotheses);
const evaluated=validate(hypotheses,learnStage('verify'));
const snapshot={version:'public-froslass-v1',scope:'g1_4',pilotSplit,lessons:evaluated};
save('memory-v1.json',snapshot);
const locked=read(out+'memory-v1.json');
const bank=JSON.parse(locked).lessons.filter(l=>l.accepted);
const tags=['A','B','C','D'];
for(const row of panelRecords.filter(r=>pilotSplit.test.includes(r.foe))){
 const results={};
 for(const mode of tags){
  const r=runPolicy(row,mode,bank);
  const changed=r.decisions.filter(x=>x.pick!==x.base);
  results[mode]={win:r.win,turns:r.decisions.length,changes:changed.length,
    goals:r.decisions.map(x=>x.goal),moves:r.decisions,hash:hash(JSON.stringify(r.events))};
 }
 writeRow('evaluation',{seed:row.seed,foe:row.foe,results});
}
assert.equal(read(out+'memory-v1.json'),locked);
save('pilot.json',{total,version:snapshot.version,memoryHash:hash(locked),accepted:bank.length,
 counts:Object.fromEntries(Object.entries(pilotSplit).map(([k,v])=>[k,panelRecords.filter(r=>v.includes(r.foe)).length]))});
