import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {publicSpeciesName} from '../md/persistent-evolution/tournament-source.mjs';
import {seedPlan,defenseGaps,admission,review,split,independentPanel,priorExposure,usageOf} from './core.mjs';
const read=p=>fs.readFileSync(p,'utf8');
const records=JSON.parse(read('research/offline/reviews.json'));
test('external evidence attached to exact paste and format',()=>{
 const s=read('arena/chimera-control.txt');
 assert.equal(review(s,records,'2026-12-24').mitigated,12);
 assert.equal(review(read('research/offline/m6.txt'),records,'2026-12-24').mitigated,14);
 assert.equal(review(s+'x',records,'2026-12-24'),null);
 const renewed={...records[0],date:'2026-12-30'};
 assert.equal(review(s,[...records,renewed],'2026-12-31').date,'2026-12-30');
 assert.equal(review(s,[...records,renewed],'2026-12-24').date,'2026-12-23');
 assert.throws(()=>review(s,records,'2027-01-10'));
 assert.throws(()=>review(s,[{...records[0],format:'M-C'}],'2026-12-24'));
});
test('date split, duplicate teams and contamination',()=>{
 const a=[20,21,22,22].map((day,i)=>({id:i,url:'https://champforge.app/en/tournaments/'+i,event:String(i),day,valid:true,team:[Math.min(2,i)]}));
 assert.equal(split(a,x=>x).excluded.length,1);
 assert.throws(()=>split([...a,a[0]],x=>x));
 a[1].event=a[0].event;assert.throws(()=>split(a,x=>x));
});
test('measured 1% threshold and missing usage',()=>{
 const row={moves:['Tackle'],nature:'Bold',ability:'Pressure'};
 const field=Array.from({length:100},(_,i)=>({team:[{...row,species:i?'A':'B'}]}));
 assert.equal(usageOf(field).usage.species.b,'active');
 assert.equal(usageOf([...field,field[2]]).usage.species.b,'low');
 assert.equal(usageOf(field).usage.species.c,undefined);
});
test('Commander gate and point limits',()=>{
 const sets=['Dondozo','Tatsugiri','C','D','E','F'].map(species=>({species,ability:'Commander',evs:{hp:2,atk:32,def:0,spa:0,spd:0,spe:32}}));
 const ok=()=>admission('directed-commander',sets,{},()=>({ok:true}),s=>s.species).eligible;
 assert(ok());sets[1].ability='Storm Drain';assert(!ok());sets[1].ability='Commander';sets[0].evs.hp++;assert(!ok());
});
test('no type lookup when external evidence is absent',()=>{
 assert.deepEqual([...defenseGaps(null)],[]);
 assert.deepEqual([...defenseGaps(records[0])],['Ground','Ghost']);
});
test('preflight resolves native collisions deterministically without changing other seeds',()=>{
 const native=s=>[s.endsWith('|holdout|4')?'master-md-v1|charizard|screen|0':s];
 const plan=seedPlan('charizard',62,native);
 assert.deepEqual(plan,seedPlan('charizard',62,native));
 assert.equal(plan.collisions.length,1);
 assert.equal(plan.schedule['master-md-v1|charizard|holdout|4'].seed,'master-md-v1|charizard|holdout|4|retry-1');
 assert.equal(new Set(Object.values(plan.schedule).map(x=>x.token)).size,504);
 assert.throws(()=>seedPlan('charizard',62,()=>[0]),/exhausted/);
});

test('weekly archive accepts older unseen opponents without changing training folds',()=>{
 const row=(id,day,event,team)=>({id,day,event,team:[...team],valid:true,url:'https://champforge.app/en/tournaments/'+id});
 const prior=[row(1,8,'old','abcdef'),row(2,21,'select','ghijkl'),row(3,22,'test','mnopqr')];
 const ancient=row(4,4,'unseen','stuvwx');
 const base=x=>x;
 assert.deepEqual(independentPanel([ancient],prior,base,'2026-12-24'),[ancient]);
 const stored=split(prior,base);
 assert.deepEqual(stored.train,[prior[0]]);
 for(const change of [{day:1},{day:25},{event:'old'},{url:prior[1].url},{id:1},{valid:false},{team:prior[2].team}]){
  assert.throws(()=>independentPanel([{...ancient,...change}],prior,base,'2026-12-24'));
 }
 assert.throws(()=>independentPanel([ancient,{...ancient,id:9,url:row(9,4,'unseen','stuvwx').url}],prior,base,'2026-12-24'));
});

test('canonical event identities reject rank and label aliases and historical top-half exposure',()=>{
 const url=(id,rank)=>'https://hoohbattletower.com/tournaments/M-D/online/'+id+'#rank-'+rank;
 const row=(id,day,event,team,url)=>({id,day,event,team:[...team],valid:true,url});
 const base=x=>typeof x==='string'?x:x.species;
 const prior=row(1,10,'old','abcdef',url(2679,1));
 const alias=row(2,11,'renamed','ghijkl',url(2679,2));
 const novel=row(3,8,'novel','mnopqr',url(9999,1));
 const duplicateLabel=row(4,8,'renamed','stuvwx',url(9999,2));
 assert.throws(()=>independentPanel([alias],[prior],base,'2026-12-24'),/exposed canonical/);
 assert.throws(()=>independentPanel([novel,duplicateLabel],[],base,'2026-12-24'),/aliased/);
 const historical=priorExposure([{url:url(2679,1).split('#')[0],teams:[],topHalf:[['g','h','i','j','k','l']]}]);
 assert.throws(()=>independentPanel([alias],historical,base,'2026-12-24'),/exposed canonical/);
 assert.throws(()=>independentPanel([{...novel,team:alias.team}],historical,base,'2026-12-24'),/reused roster/);
 assert.deepEqual(independentPanel([novel],historical,base,'2026-12-24'),[novel]);
});

test('recover only the explicit form in the archived top-half Regigigas sheets',()=>{
 const archive=JSON.parse(read('research/offline/regigigas-archive.json'));
 assert.equal(archive.fixtures.length,2);
 for(const fixture of archive.fixtures){
  assert(fixture.placing<=fixture.topHalfCutoff);
  const female=fixture.decklist.find(m=>m.name==='Indeedee ♀');
  assert(female);
  assert.equal(publicSpeciesName(female),'indeedee-f');
  assert(female.attacks.includes('Follow Me'));
 }
 assert.throws(()=>publicSpeciesName({name:'Indeedee ♀',id:'indeedee'}),/conflicting/);
});

test('Commander review retains neutral separately from mitigated and threats',()=>{
 const s=read('arena/commander-20261217.txt'),r=review(s,records,'2026-12-24');
 assert.equal(r.threats.length,10);assert.equal(r.neutral,1);assert.equal(r.mitigated,9);
 assert.deepEqual(r.neutralNames,['Primarina']);
 for(const change of [{neutral:0},{mitigated:10},{neutralNames:['Rillaboom']},{unavailable:1}])
  assert.throws(()=>review(s,[{...r,...change}],'2026-12-24'));
});
