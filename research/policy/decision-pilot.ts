// Independent policy experiment, not a production policy replacement.
// Source inspiration: public PokéSynergy architecture and regret documentation, not the inaccessible Dec 7 video.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadDex} from '../src/engine/load.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
import {hash32} from '../src/engine/stats.ts';
import {buildModel} from '../src/engine/policy/model.ts';
import {jointActions,encodeJoint} from '../src/engine/policy/actions.ts';
import {opponentPlan,evaluate,planSlot,POSITION_WEIGHT} from '../src/engine/policy/heuristic.ts';
const dex=loadDex();
const readTeam=n=>importTeam(fs.readFileSync('../arena/'+n+'-control.txt','utf8'));
const teams={commander:readTeam('commander'),chimera:readTeam('chimera')};
for(const t of Object.values(teams))assert(validateTeam(t).ok);
const scenarios=['baseline','attack-heavy','protect-heavy','support-heavy','fakeout-heavy'];
function hypotheses(opp){
 return scenarios.map((kind,i)=>opp.map(opts=>{
  if(!i)return opts;
  const target=['','attack','protect','support','fakeout'][i];
  const weighted=opts.map(o=>({...o,p:o.p*(o.kind===target?3:1)}));
  const sum=weighted.reduce((a,o)=>a+o.p,0);
  return sum?weighted.map(o=>({...o,p:o.p/sum})):weighted;
 }));
}
const out='../reports/policy-pilot/';fs.mkdirSync(out,{recursive:true});
const rows=fs.openSync(out+'turns.jsonl','w');
function wrap(base,variant,context){
 return {name:variant,preview:i=>base.preview(i),choose:view=>{
  const start=performance.now(),original=base.choose(view);
  if(view.request.forceSwitch)return original;
  const model=buildModel(view,dex);model.positionWeight=POSITION_WEIGHT;
  const opp=opponentPlan(model),hs=hypotheses(opp);
  const legal=jointActions(view);
  assert(legal.length,'no enumerated actions');
  const scored=legal.map(j=>{const plans=j.map(a=>planSlot(model,a));return {choice:encodeJoint(j),plans,score:evaluate(model,plans,hs[0]).score};});
  assert(scored.every(x=>Number.isFinite(x.score)),'nonfinite score');
  scored.sort((a,b)=>b.score-a.score||a.choice.localeCompare(b.choice));
  const selected=scored.find(x=>x.choice===original);assert(selected,'baseline action not enumerated');
  const frontier=scored.slice(0,12);
  if(!frontier.some(x=>x.choice===original))frontier.push(selected);
  const robust=frontier.map(x=>{const values=hs.map(h=>evaluate(model,x.plans,h).score);return {choice:x.choice,values,score:0.75*values.reduce((a,b)=>a+b,0)/values.length+0.25*Math.min(...values)};}).sort((a,b)=>b.score-a.score||a.choice.localeCompare(b.choice));
  const chosen=variant==='robust' ? robust[0].choice:original;
  assert(legal.some(j=>encodeJoint(j)===chosen));
  fs.writeSync(rows,JSON.stringify({...context,variant,turn:view.turn,legal:legal.length,original,chosen,shallowBest:scored[0].choice,shallowGap:Math.max(0,scored[0].score-selected.score),robustBest:robust[0],changed:chosen!==original,ms:performance.now()-start})+'\n');
  return chosen;
 }};
}
const results=[];
for(const roster of ['commander','chimera']){
 const foe=roster==='commander'?'chimera':'commander';
 for(let seedIndex=0;seedIndex<4;seedIndex++)for(const side of ['p1','p2'])for(const variant of ['control','robust']){
  const seed='policy-v1|'+roster+'|'+seedIndex;
  const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s)));
  const idx=side==='p1'?0:1;
  const p=agents.map(a=>a.player);
  p[idx]=wrap(p[idx],variant,{roster,foe,seed,side});
  const r=playBattle({p1:teams[side==='p1'?roster:foe],p2:teams[side==='p2'?roster:foe],players:p,assume:agents.map(a=>a.assume),seed,maxTurns:180});
  assert(r.endedBy!=='turncap'&&r.p1.stats.invalid+r.p2.stats.invalid===0,'invalid or incomplete battle');
  results.push({roster,foe,seed,side,variant,win:r.winner===side?1:r.winner?0:.5});
 }
}
fs.closeSync(rows);
const turns=fs.readFileSync(out+'turns.jsonl','utf8').trim().split('\n').map(JSON.parse);
const summary={scope:'32 paired development games, shallow score gaps (not outcome regret), five reweighted opponent distributions (not five independently sampled replies); no deeper native continuation or promotion',games:results.length,results,diagnostics:['control','robust'].map(v=>{const t=turns.filter(x=>x.variant===v),r=results.filter(x=>x.variant===v);return {variant:v,games:r.length,wins:r.reduce((a,x)=>a+x.win,0),turns:t.length,meanShallowGap:t.reduce((a,x)=>a+x.shallowGap,0)/t.length,changed:t.filter(x=>x.changed).length,maxMs:Math.max(...t.map(x=>x.ms))};})};
fs.writeFileSync(out+'summary.json',JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
