import fs from 'node:fs';
import {loadDex} from '../src/engine/load.ts';
import {analyzePreview} from '../src/engine/policy/preview.ts';
import {importTeam} from '../src/engine/sets.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {hash32} from '../src/engine/stats.ts';
const dex=loadDex();
const field=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8')).teams;
const zero={hp:0,atk:0,def:0,spa:0,spd:0,spe:0};
for(const roster of ['commander','chimera']){
 const team=importTeam(fs.readFileSync('../arena/'+roster+'-control.txt','utf8'));
 const rows=[];
 for(const foe of field){
  const oppTeam=foe.sets.map(s=>({...s,evs:zero}));
  const choices={}, reverseChoices={};
  const add=(counts,sets,indices)=>{const key=indices.map(i=>sets[i].species).sort().join('+');counts[key]=(counts[key]||0)+1;};
  const start=performance.now();
  const rev=[...team].reverse();
  for(let k=0;k<16;k++){
   const u=(k+.5)/16;
   add(choices,team,analyzePreview(dex,{side:'p1',myTeam:team,oppTeam},u).chosen.slice(0,2));
   add(reverseChoices,rev,analyzePreview(dex,{side:'p1',myTeam:rev,oppTeam},u).chosen.slice(0,2));
  }
  const previewMs=performance.now()-start;
  const variants={};
  for(const variant of (roster==='commander'?['natural','delayed-commander']:['natural'])){
   const stats={wins:0,ties:0,caps:0,invalid:0,coreLead:0,activation:0};
   for(let k=0;k<4;k++){
    const side=k%2?'p2':'p1',seed='independent-audit|'+roster+'|'+foe.id+'|'+Math.floor(k/2);
    const agents=['p1','p2'].map(s=>makePlayer({type:'heuristic'},dex,hash32(seed+'|'+s)));
    const chosen=agents[k%2].player;
    if(variant==='delayed-commander'){
     const base=chosen.preview.bind(chosen);
     chosen.preview=info=>{
      const command=base(info);
      const slots=command.slice(5).split('');
      if(slots.slice(0,2).every(s=>s==='1'||s==='2')) [slots[1],slots[2]]=[slots[2],slots[1]];
      return 'team '+slots.join('');
     };
    }
    const x=playBattle({p1:k%2?foe.sets:team,p2:k%2?team:foe.sets,players:agents.map(a=>a.player),assume:agents.map(a=>a.assume),seed,maxTurns:180,keepLog:true});
    stats.wins+=Number(x.winner===side);stats.ties+=Number(!x.winner&&x.endedBy!=='turncap');stats.caps+=Number(x.endedBy==='turncap');
    stats.invalid+=x.p1.stats.invalid+x.p2.stats.invalid;
    stats.coreLead+=Number(x[side].leads.includes(0)&&x[side].leads.includes(1));
    stats.activation+=Number(x.log?.some(line=>line.includes('|-activate|'+side)&&line.includes('Commander')));
   }
   variants[variant]=stats;
  }
  rows.push({opponent:foe.id,choices,reverseChoices,previewMs,variants});
 }
 console.log(JSON.stringify({roster,firstSlots:team.slice(0,2).map(s=>s.species),rows}));
}
