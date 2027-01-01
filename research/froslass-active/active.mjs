import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {projection,stable} from '../public-lookahead/search.mjs';
import {analyzeOpening} from '../decision-tools/adapter.mjs';
import {recall} from '../decision-tools/tools.mjs';
const cache=new Map(),training=new Map();
export const stats={games:0,computed:0,hits:0,eligible:0,changed:0,related:0,reasons:{},cells:0};
export function attach(player,dex,learn){
 const choose=player.choose.bind(player);
 let opening=null;
 player.choose=(v,ctx)=>{
  const base=choose(v,ctx);
  if(opening||v.turn!==1||!v.request?.active||v.request.forceSwitch)return base;
  const p=projection(v),root=createHash('sha256').update(stable(p)).digest('hex');
  const id=root+'|'+base;
  let data=cache.get(id);
  if(!data){
   const {decision:d,diagnostic:a}=analyzeOpening(v,base,dex,'shadow');
   assert.notEqual(a.status,'invalid-evidence');
   if(a.status==='unavailable'){
    assert.equal(d.reason,'unsupported-opening',JSON.stringify(d));
    data={choice:base,reason:d.reason,lesson:null,declined:d.declined??null};
   }else{
    assert.equal(d.root,root);
    const c=a.candidate;
    const eligible=c.choices.filter(x=>c.eligible.includes(x));
    const best=eligible.sort((x,y)=>c.weights[c.choices.indexOf(y)]-c.weights[c.choices.indexOf(x)])[0];
    const use=c.converged&&best&&c.weights[c.choices.indexOf(best)]>c.weights[0];
    data={choice:use?best:base,reason:!c.converged?'unresolved':!best?'risk-check':use?'override':'baseline-weight',
     eligible:eligible.length,lesson:a.lesson,gap:c.gap,iterations:c.iterations,weights:c.weights,choices:c.choices};
    stats.cells+=d.traces.length;
   }
   cache.set(id,data);stats.computed++;
  }else stats.hits++;
  assert(p.legal.includes(data.choice));
  const query={family:p.opp.preview.map(x=>x.species).sort().join('|'),root,version:'froslass-active-v1',lesson:data.lesson};
  if(learn&&data.lesson)training.set(id,query);
  const related=learn?[]:recall([...training.values()],query);
  opening={root,base,...data,related:related.map(x=>x.root)};
  stats.games++;stats.related+=Number(related.length>0);stats.eligible+=Number(!!data.eligible);
  stats.changed+=Number(base!==data.choice);stats.reasons[data.reason]=(stats.reasons[data.reason]??0)+1;
  return data.choice;
 };
 return ()=>{assert(opening);return opening;};
}
export const memory=()=>[...training.values()];
