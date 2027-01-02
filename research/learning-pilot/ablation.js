let profile,rollSeed,decisions,skipAnalysis,lessonProbe,didProbe,applyDecision;
forced=true;
const panelRecords=holdoutRecords.filter(r=>r.name==='g1_4');
const pilotSplit=partition(field.test);
assert.equal(panelRecords.length,200);
const writeRow=(path,row)=>fs.appendFileSync(out+path+'.jsonl',JSON.stringify(row)+'\n');
function runPolicy(row,mode,bank=[],target=null){
 profile=mode;record=row;decisions=[];lessonProbe=target;didProbe=false;skipAnalysis=!!target;
 applyDecision=d=>{
  const decision=['A','B','C','D','noSolver'].includes(mode)?
   decide(d,mode==='noSolver'?'B':mode,bank):reassess(d,mode,bank);
  Object.assign(d,decision);return decision.pick;
 };
 const {name,seed,foe,side,own,opp}=row;
 const r=play(name,field.test.find(f=>f.id===foe),seed,side==='p2','native','off');
 assert.deepEqual(r.own,own);assert.deepEqual(r.opp,opp);
 if(target)assert(didProbe);
 else if(mode==='A'&&rollSeed===row.seed){
  assert.equal(hash(JSON.stringify(r.events)),row.hash);assert.equal(r.win,row.win);
 }
 return {...r,decisions};
}

{
 const directory='research/learning-pilot/';
 const frozenText=read(directory+'memory-v1.json');
 assert.equal(hash(frozenText),'db93395ae207a33e764ae8b4311fe529f8d949355ea832e0886b9f943df4cd50');
 const saved=JSON.parse(frozenText);
 assert.equal(saved.scope,'g1_4');assert.deepEqual(saved.pilotSplit,pilotSplit);
 const samples=gunzipSync(Buffer.from(read(directory+'reflection.gz.b64'),'base64')).toString().trim().split('\n').map(JSON.parse);
 assert.equal(samples.length,403);
 for(const r of samples)assert(['train','verify'].includes(r.stage)&&pilotSplit[r.stage].includes(r.foe));
 const lessons=validate(reflect(samples.filter(r=>r.stage==='train')),samples.filter(r=>r.stage==='verify'));
 assert.deepEqual(lessons,saved.lessons);
 const bank=lessons.filter(x=>x.accepted);
 const modes=['A','B','C','D','offense','protection','noSolver','adaptive','combined','verifiedOnly'];
 const k=Number(process.env.PILOT_SEED);
 assert([0,1,2].includes(k));
 const tokens=new Set();
 for(const row of panelRecords.filter(x=>pilotSplit.test.includes(x.foe))){
  rollSeed=k?row.seed+'|later-turn-v1|'+k:row.seed;
  const token=seedFrom(rollSeed).join();
  assert(!tokens.has(token));tokens.add(token);
  const results={};
  let prefix;
  for(const mode of modes){
   const r=runPolicy(row,mode,bank);
   const opening=r.events.slice(0,r.events.indexOf('|turn|2'));
   if(prefix)assert.deepEqual(opening,prefix);else prefix=opening;
   const changes=r.decisions.filter(x=>x.pick!==x.base);
   const digest=hash(JSON.stringify(r.events));
   if(mode!=='A'&&!changes.length)assert.equal(digest,results.A.hash);
   results[mode]={win:r.win,hash:digest,changes:changes.length,decisions:r.decisions.length,
     goals:r.decisions.map(x=>x.goal),changedByMemory:r.decisions.filter(x=>x.changedByMemory).length};
  }
  writeRow('comparison',{seed:row.seed,foe:row.foe,k,token,results});
 }
 assert.equal(tokens.size,58);assert.equal(total.games,580);
 assert.equal(read(directory+'memory-v1.json'),frozenText);
 save('summary.json',{total,k,modes});
}
