// Post hoc opening sensitivity on the same sampled native route. No battles.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {hash32,rng} from '../../../champions-lab/src/engine/stats.ts';
import {unitOf,analyzePreview} from '../../../champions-lab/src/engine/policy/preview.ts';
import {loadDex} from '../../../champions-lab/src/engine/load.ts';
import {importTeam} from '../../../champions-lab/src/engine/sets.ts';
import {fixture} from '../../shadow/shadow.mjs';
import {holdout} from '../panel.mjs';
import manifest from '../manifest.json' with {type:'json'};

const dex=loadDex(),panel=holdout(),out=[];
for(const [k,[trainer,profile]] of [['Reina','current'],['Reina','antimeta'],['Kaede','current']].entries()){
 const {myTeam}=fixture(trainer,profile);
 const mine=myTeam.map(s=>unitOf(dex,s,false));
 let commander=0,fakeOut=0;
 for(const {index,rows} of panel){
  const oppTeam=importTeam(rows.map(([mon,item,ability,nature,moves])=>
   mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n'));
  const foes=oppTeam.map(s=>unitOf(dex,s,true));
  const check=foes.some(u=>u.moves.some(m=>['haze','clearsmog','psychup'].includes(m))||
   u.ability==='unaware'||/^mirror ?herb$/i.test(u.set.item));
  const {body}=JSON.parse(fs.readFileSync('reports/four/'+k+'-'+index+'.json'));
  for(const [i,{A}] of body.rows.entries()){
   const {seed}=manifest.schedule[k*70+index*2+i][1];
   const a=analyzePreview(dex,{myTeam,oppTeam},rng(hash32(seed+'us'))());
   assert.equal('team '+a.chosen.map(n=>n+1).join(''),A.choice);
   const [winner,...others]=a.leadScores;
   const changes=bonus=>others.some(r=>r.score-bonus(r.pair)>winner.score-bonus(winner.pair)+1e-10);
   if(changes(pair=>trainer==='Reina'&&pair.includes(0)&&pair.includes(1)&&a.chosenMega!==1?
    1.7*(check?.22:.48):0))commander++;
   if(changes(pair=>.3*pair.filter(j=>mine[j].tags.has('fakeout')).length))fakeOut++;
  }
 }
 out.push({trainer,profile,commander,fakeOut});
}
console.log(out);
fs.writeFileSync('research/four/bonus.json',JSON.stringify(out,null,2)+'\n');
