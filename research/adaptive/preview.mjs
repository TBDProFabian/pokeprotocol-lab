import {fingerprint} from '../../arena/roster.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export function loadHistory(path, synthetic) {
 const bridge=fileURLToPath(new URL('./memory.py',import.meta.url));
 const run=spawnSync('python',['-B',bridge,path],{
  input:synthetic===undefined?'':JSON.stringify(synthetic),encoding:'utf8',maxBuffer:16*1024*1024
 });
 if(run.status!==0)return null;
 try { return JSON.parse(run.stdout); } catch { return null; }
}

const pairKey=pair=>pair.toSorted().join('|');
const validPair=(pair,team)=>Array.isArray(pair)&&pair.length===2&&pair[0]!==pair[1]&&
 pair.every(name=>team.some(set=>set.species===name));

// Pure post-processing of one baseline call. No RNG or changes to turn decisions.
export function adapt(original,info,trainer,teamHash,history) {
 if(!Array.isArray(history)||!['Reina','Kaede'].includes(trainer)||!/^[a-f0-9]{64}$/.test(teamHash)||
    !/^team [1-6]{4}$/.test(original)||info?.myTeam?.length!==6)return original;
 const key=fingerprint(info.oppTeam);
 if(!key)return original;
 const rows=history.filter(r=>r?.trainer===trainer&&r.teamHash===teamHash&&r.fingerprint===key);
 if(rows.length<8||rows.some(r=>!validPair(r.own,info.myTeam)||!validPair(r.foe,info.oppTeam)||
    !['win','loss','tie'].includes(r.outcome)))return original;
 const groups=Map.groupBy(rows,r=>pairKey(r.foe));
 const modal=[...groups.values()].sort((a,b)=>b.length-a.length)[0];
 const frequency=modal.length/rows.length;
 if(frequency<0.6)return original;
 const four=original.slice(5).split('');
 if(new Set(four).size!==4)return original;
 const score=pair=>{
  const own=pairKey(pair.map(i=>info.myTeam[Number(i)-1].species));
  const samples=modal.filter(r=>pairKey(r.own)===own);
  if(samples.length<3)return null;
  const points=samples.reduce((total,r)=>total+(r.outcome==='win'?1:r.outcome==='tie'?0.5:0),0);
  return (points+3)/(samples.length+6);
 };
 const base=score(four.slice(0,2));
 if(base===null)return original;
 let best=base, choice=original;
 for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
  const leads=[four[i],four[j]], value=score(leads);
  if(value!==null&&value>best&&(value-base)*frequency>=0.15){
   best=value;
   choice='team '+[...leads,...four.filter(n=>!leads.includes(n))].join('');
  }
 }
 return choice;
}
