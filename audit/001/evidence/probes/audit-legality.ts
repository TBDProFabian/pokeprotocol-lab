import fs from 'node:fs';
import {importTeam,validateTeam,statPointProblems} from '../src/engine/sets.ts';
const paste=fs.readFileSync('../teams/md-genesis-a.txt','utf8');
const base=importTeam(paste);
for (const [key, fn] of Object.entries({
 duplicateSpecies:t=>{t[1]=structuredClone(t[0]);t[1].item='';},
 duplicateItem:t=>{t[1].item=t[0].item;},
 illegalMove:t=>{t[0].moves[0]='Splash';},
 wrongAbility:t=>{t[0].ability='Wonder Guard';},
 oversizedStat:t=>{t[0].evs.hp=33;},
 fiveMembers:t=>{t.pop();},
 noStats:t=>{for(const k of Object.keys(t[0].evs))t[0].evs[k]=0;},
})) {
 const t=structuredClone(base);fn(t);console.log(JSON.stringify({key,...validateTeam(t),statPointProblems:statPointProblems(t[0].evs)}));
}
