import {adapt} from '../adaptive/preview.mjs';
import {classify,plans,schema} from './classify.mjs';

export const roles=['12','13','14','23','24','34'];
export function reorder(original,role){
 if(!roles.includes(role)||!/^team [1-6]{4}$/.test(original)||new Set(original.slice(5)).size!==4)
  throw Error('invalid preview');
 const four=Array.from(original.slice(5));
 const leads=Array.from(role,i=>four[Number(i)-1]);
 return 'team '+leads.concat(four.filter(i=>!leads.includes(i))).join('');
}

const validScope=(trainer,hash)=>['Reina','Kaede'].includes(trainer)&&/^[a-f0-9]{64}$/.test(hash);
const fallback=new Set(['unseen-roster','insufficient-rooms','insufficient-baseline-lead','insufficient-alternative-lead']);
const validCounts=c=>c&&[c.pairs,c.gains,c.losses].every(n=>Number.isSafeInteger(n)&&n>=0)
 &&c.pairs%2===0&&c.gains+c.losses<=c.pairs;
export function gate(fit,validation){
 if(!validCounts(fit)||!validCounts(validation))return 'malformed-evidence';
 if(fit.pairs<8)return 'need-fit-rosters';
 if(validation.pairs<4)return 'need-validation-rosters';
 const net=fit.gains-fit.losses;
 if(net<2||net/(fit.pairs+8)<0.05)return 'weak-fit';
 const held=validation.gains-validation.losses;
 if(held<1||held/(validation.pairs+8)<0.05)return 'validation-veto';
 return 'qualified';
}

// One observation per roster and side. The other five positions were paired against 12.
function summarize(blocks,role){
 let gains=0,losses=0;
 for(const b of blocks){
  if(!b.wins['12']&&b.wins[role])gains++;
  if(b.wins['12']&&!b.wins[role])losses++;
 }
 return {pairs:blocks.length,gains,losses};
}
function checked(blocks,scope,plan){
 const keys=new Set();
 for(const b of blocks){
  const key=b.baseKey+'|'+b.side;
  if(b.trainer!==scope.trainer||b.teamHash!==scope.teamHash||b.plan!==plan||
     b.source!=='synthetic-native-v1'||!b.audited||!['p1','p2'].includes(b.side)||
     !/^[a-f0-9]{64}$/.test(b.baseKey)||keys.has(key)||roles.some(r=>typeof b.wins[r]!=='boolean'))
   throw Error('invalid paired evidence');
  keys.add(key);
 }
 if(new Set(blocks.map(b=>b.baseKey)).size*2!==keys.size)throw Error('incomplete side pair');
}
export function select(scope,plan,fit){
 if(!validScope(scope.trainer,scope.teamHash)||!plans.includes(plan))throw Error('bad scope');
 checked(fit,scope,plan);
 const comparisons=roles.slice(1).map(role=>({role,...summarize(fit,role)}));
 const winner=comparisons.toSorted((a,b)=>(b.gains-b.losses)-(a.gains-a.losses))[0];
 return {role:winner.role,fit:winner,comparisons};
}
export function validate(scope,plan,fit,validation,selected){
 const ref=select(scope,plan,fit);
 if(ref.role!==selected.role)throw Error('changed candidate');
 checked(validation,scope,plan);
 const sources=[...new Set(fit.concat(validation).map(b=>b.baseKey))].sort();
 if(sources.length*2!==fit.length+validation.length)throw Error('roster leakage');
 const held=summarize(validation,ref.role);
 return {schema,source:'synthetic-native-v1',trainer:scope.trainer,teamHash:scope.teamHash,plan,
  sources,...ref,validation:held,gate:gate(ref.fit,held)};
}

export function decide(original,info,scope,history,model){
 const {trainer,teamHash}=scope;
 const exact={};
 const choice=adapt(original,info,trainer,teamHash,history,exact);
 const answer=(tier,reason,proposal=original)=>({choice:proposal,tier,reason,exactReason:exact.reason});
 if(!fallback.has(exact.reason))
  return answer(exact.reason==='recommended'||exact.reason==='insufficient-weighted-gain'?'exact':'baseline',exact.reason,choice);
 const sheet=classify(info.oppTeam);
 if(!sheet||!validScope(trainer,teamHash)||new Set(original.slice(5)).size!==4)return answer('baseline','incompatible-input');
 if(!Array.isArray(model))return answer('baseline','no-model');
 const entries=model.filter(e=>e?.trainer===trainer&&e.teamHash===teamHash&&e.plan===sheet.plan);
 if(entries.length!==1)return answer('baseline','no-unique-model');
 const entry=entries[0];
 if(entry.schema!==schema||entry.source!=='synthetic-native-v1'||!roles.slice(1).includes(entry.role)||
    entry.fit?.role!==entry.role||!Array.isArray(entry.sources)||
    entry.sources.some(k=>!/^[a-f0-9]{64}$/.test(k))||new Set(entry.sources).size!==entry.sources.length||
    entry.sources.length*2!==entry.fit.pairs+entry.validation?.pairs)return answer('baseline','malformed-evidence');
 if(entry.sources.includes(sheet.baseKey))return answer('baseline','source-roster');
 const reason=gate(entry.fit,entry.validation);
 if(reason!=='qualified'||entry.gate!==reason)return answer('baseline',reason==='qualified'?'unvalidated':reason);
 return answer('archetype','qualified',reorder(original,entry.role));
}
