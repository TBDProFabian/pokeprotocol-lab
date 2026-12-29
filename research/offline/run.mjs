import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,exportTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {unitOf} from '../../champions-lab/src/engine/policy/preview.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {fingerprint} from '../../arena/roster.mjs';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {coherenceAdvisories,key} from '../shared/discovery_usage_gate.ts';
import {buildId,FORMAT,researchSpread} from '../md/persistent-evolution/core.mjs';
import {seedPlan,defenseGaps,admission,usageOf,review,split,independentPanel,priorExposure,hash} from './core.mjs';
import {weekendField,WEEKEND_DIGEST} from './weekend.mjs';
const root='research/offline/',read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const mode=process.argv[2],date=process.argv[3];
const weekend=process.env.POKEPROTOCOL_WEEKEND_CHALLENGER==='1';
if(weekend)assert(mode==='discovery'&&date==='2026-12-28'&&!process.argv[4]);
assert(['discovery','commander','froslass','charizard'].includes(mode)&&/^\d{4}-\d\d-\d\d$/.test(date));
const out='reports/offline/'+mode+'/';
fs.mkdirSync(out,{recursive:true});
const save=(file,x)=>fs.writeFileSync(out+file,JSON.stringify(x)+'\n',{flag:'wx'});
const log=(stage,x)=>console.log('OFFLINE',stage,JSON.stringify(x));
const cert=json('reports/md/migration-certification.json');
assert(cert.passed&&cert.format===FORMAT);
assert.equal(json('data/md/discovery-mode.json').mode,'competitive');
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex(),data=json('data/md/dex.json');
const index=new Map(data.species.map(s=>[s.id,s]));
const base=s=>{
 let k=key(s.species);
 for(const [prefix,suffix] of [['alolan','alola'],['hisuian','hisui'],['galarian','galar'],['paldean','paldea']]){
  if(k.startsWith(prefix)&&index.has(k.slice(prefix.length)+suffix)){k=k.slice(prefix.length)+suffix;break;}
 }
 return index.get(k).baseSpecies;
},move=m=>dex.getMove(m);
const stone=s=>data.items.find(i=>i.id===key(s.item))?.megaStone?.[s.species];
const boss=mode==='commander',track=boss?'directed-commander':'discovery-competitive';
const records=json(root+'reviews.json');
const solar=mode==='charizard',anchor=solar?'Charizard':'Froslass';
const archive=json(root+'sheets.json');
const diagnostic=(solar||mode==='froslass')&&date==='2026-12-24'&&!process.argv[4];
// Preserve the December Froslass search recipe for a genuinely new panel; do not retrain on it.
const registered=mode==='froslass'&&(diagnostic||process.argv[4])?json(root+'froslass-freeze-20261224.json'):null;
const december=diagnostic||!!registered;
// Commander uses the same existing expanded tournament benchmark without inheriting
// the Froslass/Charizard-specific Mega generation recipe.
const benchmarkPanel=diagnostic||(boss&&date==='2026-12-24'&&!process.argv[4]);
if(benchmarkPanel)archive.push(...json(root+'dec24.json'));
const panel=benchmarkPanel?json(root+'dec24-final.json'):process.argv[4]?json(process.argv[4]):[];
assert(Array.isArray(panel)&&(!process.argv[4]||panel.length));
assert(panel.every(f=>date.startsWith('2026-12-')&&f.day>=(benchmarkPanel?23:2)&&f.day<=Number(date.slice(-2))));
const raw=archive.concat(panel);
const parseSheet=({rows,...meta})=>{
 const team=importTeam(rows.map(([s,i,a,n,m])=>s+' @ '+i+'\nAbility: '+a+'\nLevel: 50\n'+n+' Nature\n- '+m.join('\n- ')).join('\n\n'));
 for(const s of team)s.evs=unitOf(dex,s,true).set.evs;
 const validation=validateTeam(team),signed=!!fingerprint(team);
 if(!signed||!validation.ok)log('invalid-sheet',{id:meta.id,signed,problems:validation.problems});
 return {...meta,team,valid:signed&&validation.ok};
};
const inputs=raw.map(parseSheet);
// Keep earlier diagnostic rosters ahead of the new panel, even on the same date.
const past=inputs.slice(0,archive.length);
const keySix=f=>f.team.map(base).sort().join('|');
let field;
if(weekend){
 field=weekendField(validateTeam,base);
}else if(process.argv[4]){
 // Freeze training and selection from the weekly archive. A pre-existing unexposed event
 // can be a validation event regardless of its day; no panel row enters the search.
 const known=past.concat(...['dec24.json','dec24-final.json'].map(path=>json(root+path).map(parseSheet)),
  priorExposure(json('research/dec17/field.json')));
 field=split(past,base);
 field.test=independentPanel(inputs.slice(archive.length),known,base,date);
}else{
 const prior=new Set(past.filter(f=>f.valid).map(keySix));
 const unseen=inputs.slice(archive.length).filter(f=>!prior.has(keySix(f)));
 field=split([...past,...unseen],base);
 for(const f of inputs.slice(archive.length))if(!unseen.includes(f))field.excluded.push([f.id,'prior roster']);
 if(panel.length){
  field.test=field.test.filter(f=>panel.some(p=>p.id===f.id));
  assert(field.test.length>=10&&new Set(field.test.map(f=>f.event)).size>=5);
 }
}
const sample=usageOf(field.train);
const featured=inputs.find(f=>f.id===54&&f.valid);assert(featured);
save('field.json',{field,sample,sourceHash:weekend?WEEKEND_DIGEST:hash(JSON.stringify(raw))});
log('ingest',{raw:raw.length,excluded:field.excluded,train:field.train.length,select:field.select.length,test:field.test.length});
const paste=weekend?read(root+'weekend-control.txt'):solar?exportTeam(field.train.find(f=>f.id===48).team):read(boss?'arena/commander-20261217.txt':'arena/chimera-control.txt');
const pre=review(paste,records,date);
const generationPre=registered?.preflight??pre;
const target=generationPre?.threats??[];
log('preflight',{mode,date,format:FORMAT,control:hash(paste),source:pre?.source??'MISSING - diagnostic only',target});
fs.writeFileSync(out+'control.txt',paste,{flag:'wx'});
const all={},ids=new Set(),quarantine={};
const control=importTeam(paste);
function enter(name,sets,parent=null){
 const reject=reason=>{quarantine[reason]=(quarantine[reason]??0)+1;return false};
 if(!sets.some(stone)||new Set(sets.map(base)).size!==6)return reject('missing mega or duplicate species');
 if((solar||mode==='froslass')&&!sets.some(s=>s.species===anchor&&stone(s)&&(!solar||key(s.item)==='charizarditey')))return reject('target Mega missing');
 if((solar||mode==='froslass')&&sets.filter(stone).length!==1)return reject('multiple Megas');
 const status=admission(track,sets,sample.usage,validateTeam,base,move);
 if(!validateTeam(sets).ok||sets.some(s=>!researchSpread(s.evs)))return reject('legality or spread');
 if(!status.eligible&&name!=='control'){
  const reason=status.reason||'usage or coherence';
  quarantine[reason]=(quarantine[reason]||0)+1;
  return false;
 }
 const k=buildId(sets);if(ids.has(k))return reject('duplicate build');
 const text=exportTeam(sets);
 const again=importTeam(text);
 const normalized=t=>t.map(s=>[s.species,key(s.item),key(s.ability),s.nature,s.moves.map(key),s.evs]);
 assert.deepEqual(normalized(again),normalized(sets));
 ids.add(k);all[name]={sets,parent,status,advice:coherenceAdvisories(sets,move,base),text};
 return true;
}
assert(enter('control',control));
if(!weekend&&!boss&&!solar)enter('reviewed',importTeam(read(root+'m6.txt')),'control');
const random=rng(hash32((december?'queen-dec24-v2:':'offline-md-1:')+mode));
const pick=xs=>xs[Math.floor(random()*xs.length)];
const pool=field.train.flatMap(f=>f.team).filter(s=>!december||!stone(s));
const gaps=defenseGaps(generationPre);
const partners=pool.filter(s=>[...gaps].some(type=>index.get(key(s.species)).types.reduce((v,t)=>v*data.typeChart[type][t],1)<1));
const threats=new Set(target.map(t=>key(t.replace(/^Mega /,'').replace('-Male',''))));
const pressure=field.train.filter(f=>f.team.some(s=>threats.has(key(base(s)))));
const training=pressure.concat(field.train.filter(f=>!pressure.includes(f)));
save('training-order.json',training.map(f=>f.id));
const pin=s=>boss?['Dondozo','Tatsugiri'].includes(base(s)):(solar||mode==='froslass')&&s.species===anchor;
function breed(parent,name,fresh){
 for(let n=0;n<600;n++){
  const sets=structuredClone(all[parent].sets);
  if(weekend){
    const s=pick(sets),stats=Object.keys(s.evs);
    const a=pick(stats.filter(k=>s.evs[k]>0)),b=pick(stats.filter(k=>s.evs[k]<32&&k!==a));
    const amount=Math.min(s.evs[a],32-s.evs[b],pick([2,4,8]));
    s.evs[a]-=amount;s.evs[b]+=amount;
    if(enter(name,sets,parent))return;
    continue;
   }
  const free=sets.map((s,i)=>pin(s)?-1:i).filter(i=>i>=0);
  if(fresh){
   for(const i of free)sets[i]=structuredClone(pick(pool));
   if(partners.length&&n%2===0)sets[pick(free)]=structuredClone(pick(partners));
  }else{
   const i=pick(free);
   if(n%2===0)sets[i]=structuredClone(pick(pool));
   else{
    const s=pick(sets),stats=Object.keys(s.evs);
    const a=pick(stats.filter(k=>s.evs[k]>0)),b=pick(stats.filter(k=>s.evs[k]<32&&k!==a));
    const amount=Math.min(s.evs[a],32-s.evs[b],pick([2,4,8]));
    s.evs[a]-=amount;s.evs[b]+=amount;
   }
  }
  if(enter(name,sets,parent))return;
 }
 throw Error('generation exhausted '+name);
}
if(weekend){
 const seed=importTeam(read(root+'weekend-seed.txt'));
 assert(enter('weekend_seed',seed,'control'),'weekend candidate failed admission');
 const choices=[
 ['iron_head',1,s=>{s.moves=s.moves.map(m=>key(m)==='swordsdance'?'Iron Head':m)}],
 ['chople',1,s=>{s.item='Chople Berry'}],
 ['dire_claw',2,s=>{s.moves=s.moves.map(m=>key(m)==='gunkshot'?'Dire Claw':m)}],
 ['froslass_bulk',0,s=>{s.evs={hp:0,atk:0,def:8,spa:26,spd:0,spe:32}}],
 ['primarina_seed',4,s=>{s.item='Grassy Seed'}],
 ['mence_modest',5,s=>{s.nature='Modest'}],
 ];
 for(const [label,i,mutate] of choices){
  const v=structuredClone(seed);mutate(v[i]);assert(enter(label,v,'weekend_seed'),'targeted variant admission '+label);
 }
}else for(let i=0;i<6;i++)breed(i<3?'control':'g1_'+(i-3),'g1_'+i,i<3);
if(december){
 for(let i=0;i<5;i++)breed('control','fresh_'+i,true);
 for(let i=0;i<3;i++){
  const variant=structuredClone(all['fresh_'+i].sets);
  const f=variant.find(pin);
  f.evs=solar?{hp:8,atk:0,def:0,spa:26,spd:0,spe:32}:{hp:0,atk:0,def:8,spa:26,spd:0,spe:32};
  assert(enter('bulk_'+i,variant,'fresh_'+i));
 }
 if(solar){
  for(let i=0;i<4;i++)breed('control','near_'+i,false);
  log('reference',paste);
 }else for(const [label,source] of [['shuca',read(root+'m6.txt')],['leftovers',paste]]){
  const v=importTeam(source);
  const eleki=v.find(s=>s.species==='Regieleki');
  eleki.moves=['Thunderbolt','Volt Switch','Electroweb','Protect'];
  eleki.item='Focus Sash';eleki.evs={hp:0,atk:0,def:2,spa:32,spd:0,spe:32};
  v.find(s=>s.species==='Heatran').nature='Modest';
  v.find(s=>s.species==='Sneasler').moves=['Dire Claw','Protect','Acrobatics','Close Combat'];
  if(enter(label,v,'control')){
   const alt=structuredClone(v);
   alt.find(pin).evs={hp:0,atk:0,def:8,spa:26,spd:0,spe:32};
   assert(enter(label+'_bulk',alt,label));
  }
 }
 log('admission',{control:all.control.status.eligible,reviewed:!!all.reviewed});
}
log('generate',{entries:Object.keys(all),quarantine,targetedOpponents:pressure.length});
const dump=(id,sets)=>({id,sets:sets.map(s=>({...s,moves:s.moves.map(m=>move(m).name)}))});
function coverage(label,foes){
 save(label+'-teams.json',Object.entries(all).map(([n,x])=>dump(n,x.sets)));
 save(label+'-opponents.json',foes.map(f=>dump(f.id,f.team)));
 execFileSync('python',['-m','research.shared.coverage_audit','--dex','data/md/dex.json','--teams',out+label+'-teams.json','--field',out+label+'-opponents.json','--output',out+label+'-coverage.json'],{stdio:['ignore','ignore','inherit']});
 const rows=json(out+label+'-coverage.json').teams;
 for(const r of rows){
  assert.equal(r.modes.length,1+all[r.id].sets.filter(stone).length);
  for(const m of r.modes)assert.equal(m.selections.length,m.mega===null?15:10);
 }
 log('coverage',{label,teams:rows.length});
}
coverage('generation',training);
const plan=seedPlan(mode,2*training.length,seedFrom);
save('seeds.json',plan);
log('seeds',{unique:Object.keys(plan.schedule).length,collisions:plan.collisions});
const seeds=new Set(),summary=[],total={games:0,attempts:0};
function play(name,foe,seed,flip,style){
 const team=all[name].sets;
 const us=makePlayer({type:'heuristic'},dex,hash32(seed+'us'));
 const them=makePlayer({type:'heuristic'},dex,hash32(seed+'them'));
 function alter(agent,fn){
  const first=agent.player.preview.bind(agent.player);
  agent.player.preview=info=>{
   const s=first(info);assert.match(s,/^team [1-6]{4}$/);
   const next=fn([...s.slice(5)].map(Number));
   assert(next.length===4&&new Set(next).size===4);
   return 'team '+next.join('');
  };
 }
 if(style==='reserve')alter(them,([a,b,c,d])=>[c,d,a,b]);
 if(style==='omit')alter(us,four=>{
  // Commander removes its defining pair. Other teams lose their natural opening duo.
  const banned=boss?team.map((s,i)=>pin(s)?i+1:0).filter(Boolean):four.slice(0,2);
  assert.equal(banned.length,2);
  return [...new Set([...four,1,2,3,4,5,6])].filter(n=>!banned.includes(n)).slice(0,4);
 });
 const agents=flip?[them,us]:[us,them],side=flip?'p2':'p1',other=flip?'p1':'p2';
 const trace=tracePlayers(agents.map(a=>a.player));
 const result=playBattle({p1:flip?foe.team:team,p2:flip?team:foe.team,seed,keepLog:true,maxTurns:180,
  players:trace.players,assume:agents.map(a=>a.assume)});
 const evidence=audit(result,trace.decisions);
 if(!evidence.valid&&weekend)log('native-failure',{name,seed,foe:foe.id,side,trace:trace.decisions,evidence:result.evidence,tail:result.log.slice(-65)});
 assert(evidence.valid&&result.seed===seed,JSON.stringify({name,seed,evidence}));
 total.games++;total.attempts+=evidence.attempts;
 const events=result.log.filter(l=>/^\|(turn|move|switch|drag|faint|-damage|-heal|-mega|-activate|win)\|/.test(l));
 assert(events.some(l=>l.startsWith('|move|')));
 return {name,seed,side,style,foe:foe.id,win:result.winner===side,
  own:result[side].brought,opp:result[other].brought,events,evidence,
  mega:events.some(l=>l.startsWith('|-mega|'+side)),commander:events.some(l=>l.startsWith('|-activate|'+side)&&l.includes('Commander'))};
}
function stage(label,names,opponents,count,style='native',repeatControl=false){
 const rows=[],repeats=[],wins=Object.fromEntries(names.map(k=>[k,0]));
 for(let i=0;i<count;i++){
  const foe=opponents[Math.floor(i/2)%opponents.length],flip=i%2===1;
  const matched=style==='reserve'||style==='omit';
  const keyName=['master-md-v1',mode,matched?'holdout':label,i].join('|');
  const {seed,token:nativeToken}=plan.schedule[keyName];
  assert.equal(seedFrom(seed).join(),nativeToken);
  const token=style+':'+nativeToken;
  assert(!seeds.has(token));seeds.add(token);
  for(const name of names){
   const r=play(name,foe,seed,flip,style);
   if(repeatControl&&name==='control'){
    const check=play(name,foe,seed,flip,style);
    assert.deepEqual(check,r);repeats.push(check);
   }
   rows.push(r);wins[name]+=Number(r.win);
  }
 }
 save(label+'.json',rows);
 if(repeatControl)save('repeats.json',repeats);
 if(december&&['holdout','alternative-leads','without-core','featured'].includes(label)){
  for(const name of names){
   const byFoe={},leads={};let used=0,megaTarget=0,signature=0;
   for(const r of rows.filter(r=>r.name===name)){
    const sets=all[name].sets;
    const tally=byFoe[r.foe]??=[0,0];tally[Number(!r.win)]++;
    const key=r.own.slice(0,2).map(i=>sets[i].species).sort().join('+');
    const ld=leads[key]??=[0,0];ld[Number(!r.win)]++;
    used+=Number(r.own.some(i=>sets[i].species===anchor));
    megaTarget+=Number(r.events.some(l=>l.startsWith('|-mega|'+r.side)&&l.includes('|'+anchor+'|')));
    signature+=Number(r.events.some(l=>l.startsWith('|move|'+r.side)&&l.includes(solar?'|Heat Wave|':'|Aurora Veil|')));
   }
   log('detail',{label,name,byFoe,leads,used,megaTarget,signatureTeamUse:signature});
  }
 }
 // Retain the legacy report flag for old receipt consumers; logs explicitly separate replay from scoring.
 const stat={label,count,wins,duplicate:repeatControl,scoredGames:rows.length,controlRepeatGames:repeats.length,
  nativeGames:rows.length+repeats.length,mega:rows.filter(r=>r.mega).length,commander:rows.filter(r=>r.commander).length};
 summary.push(stat);
 const {duplicate:legacyReplayFlag,...stageLog}=stat;
 log('stage',stageLog);
 return [...names].sort((a,b)=>wins[b]-wins[a]);
}
if(december){
 const audit=json(out+'generation-coverage.json');
 for(const t of audit.teams)log('training-risk',{name:t.id,exposed:Object.keys(t.modes[1].flaggedMoves).length});
}
if(weekend){
 const probeSeed=plan.schedule['master-md-v1|discovery|offspring|47'].seed;
 const probeFoe=training[23];
 assert.equal(probeFoe.id,1023,'diagnostic fixture moved');
 log('reproduce',{name:'control',foe:probeFoe.id,seed:probeSeed});
 play('control',probeFoe,probeSeed,true,'native');
 log('reproduce-pass',{seed:probeSeed,foe:probeFoe.id});
 total.games=0;total.attempts=0;
}
const first=stage('screen',Object.keys(all),training,2*training.length);
const parents=first.filter(n=>all[n].status.eligible&&(!weekend||n!=='control'));assert(parents.length>=2);
for(let i=0;i<(december?8:4);i++)breed(parents[i%(december?3:2)],'g2_'+i,false);
coverage('evolution',training);
const second=stage('offspring',Object.keys(all),training,2*training.length);
const final=['control',...new Set([...(weekend?['weekend_seed']:[]),...first.slice(0,2),...second.slice(0,2)].filter(n=>n!=='control'))];
const rank=stage('selection',final,field.select,160);
const pickName=rank.find(k=>k!=='control');
const frozen={policy:'heuristic',format:FORMAT,controlHash:hash(paste),candidateHash:hash(all[pickName].text),
 selected:rank[0],challenger:pickName,final,build:buildId(all[rank[0]].sets)};
if(registered)assert.deepEqual(frozen,registered.frozen,'registered Froslass freeze changed; do not open holdout');
if(december||boss||weekend){
 log('candidate',all[pickName].text);
 log('candidate-review',hash(all[pickName].text));
}
save('freeze.json',frozen);log('freeze',frozen);
const pair=['control',pickName];
stage('holdout',pair,field.test,200,'native',true);
stage('alternative-leads',pair,field.test,field.test.length*2,'reserve');
stage('without-core',pair,field.test,field.test.length*2,'omit');
stage('featured',pair,[featured],20);
coverage('validation',field.test);
if(december||boss||weekend){
 const audit=json(out+'validation-coverage.json');
 log('priority',audit.missingPriority);
 for(const t of audit.teams.filter(t=>pair.includes(t.id))){
  for(const m of t.modes)log('risks',{name:t.id,mega:m.mega,moves:Object.keys(m.flaggedMoves)});
 }
}
const selected=all[frozen.selected],post=frozen.selected==='control'?pre:review(selected.text,records,date);
log('selected',selected.sets.map(s=>[s.species,s.item]));
const candidateReview=review(all[pickName].text,records,date);
save('report.json',{mode,date,pre,post,candidateReview,all,summary,total,frozen,quarantine,registeredFreeze:registered?.date??null,...(weekend?{weekendBenchmark:WEEKEND_DIGEST}:{})});
fs.writeFileSync(out+'selected.txt',selected.text,{flag:'wx'});
fs.writeFileSync(out+'challenger.txt',all[pickName].text,{flag:'wx'});
log('finish',{mode,total,quarantine,decision:'pending independent verification'});

