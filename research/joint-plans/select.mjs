// Research only. No outcome, private opponent state or battle context.
import {effectAvailable} from '../support-potential/option.mjs';
export function select(base, pruned, full, legal, conditions, weather){
 const valid=new Set(legal);
 const original=[...new Set([base,...pruned])].slice(0,4);
 if(original.length!==4||original.some(x=>!valid.has(x)))throw Error('invalid control');
 const plans=new Map();
 for(const {choice,joint} of full){
  if(!valid.has(choice)||plans.has(choice))throw Error('invalid joint');
  const goals=[];
  for(const a of joint){
   if(a.kind==='switch')goals.push('pivot');
   if(a.kind!=='move')continue;
   if(effectAvailable(a.id,conditions,weather))goals.push(a.id);
   if(a.id==='fakeout')goals.push('disrupt');
   if(['swordsdance','calmmind'].includes(a.id))goals.push('setup');
   if(a.id==='protect')goals.push('preserve');
  }
  plans.set(choice,[...new Set(goals)]);
 }
 if(plans.size!==valid.size)throw Error('incomplete enumeration');
 const stages={};
 for(const goal of ['tailwind','auroraveil','setup','disrupt','preserve','pivot']){
  const has=c=>plans.get(c).includes(goal);
  stages[goal]={eligible:legal.filter(has).length,afterSlot:pruned.filter(has).length,control:original.filter(has).length};
 }
 // Highest-ranked missing field effect first, then other missing functions.
 const trial=original.slice();
 let reason=null;
 for(const group of [['tailwind','auroraveil'],['setup','disrupt','preserve','pivot']]){
  const pick=full.find(({choice})=>plans.get(choice).some(g=>group.includes(g)&&!stages[g].control));
  if(pick){
   trial[3]=pick.choice;
   reason={added:pick.choice,removed:original[3],goals:plans.get(pick.choice),rank:full.indexOf(pick)+1};
   break;
  }
 }
 for(const [g,s] of Object.entries(stages))s.trial=trial.filter(c=>plans.get(c).includes(g)).length;
 return {original,trial,stages,reason};
}
