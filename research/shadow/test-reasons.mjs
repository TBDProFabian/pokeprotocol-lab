import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {adapt} from '../adaptive/preview.mjs';
import {fingerprint} from '../../arena/roster.mjs';

const sets=JSON.parse(readFileSync(new URL('../dec17/field.json',import.meta.url)))[0].teams[1]
 .map(([species,item,ability,,moves])=>({species,item,ability,moves}));
const version='c'.repeat(64);
const baseline='team 1234';
const names=(a,b)=>[sets[a].species,sets[b].species];
const record=(alt,win)=>({trainer:'Reina',teamHash:version,fingerprint:fingerprint(sets),
 own:alt?names(0,2):names(0,1),foe:names(1,3),outcome:win?'win':'loss'});
const history=Array.from({length:8},(_,i)=>record(i>=4,i>=4));
function verify(rows,reason,oppTeam=sets){
 const args=[baseline,{myTeam:sets,oppTeam},'Reina',version,rows];
 const diagnostics={};
 const proposal=adapt(...args,diagnostics);
 assert.equal(diagnostics.reason,reason);
 assert.equal(proposal,adapt(...args));
 assert.equal(proposal,reason==='recommended'?'team 1324':baseline);
}
test('coverage diagnostics preserve exact baseline',()=>{
 verify(history,'incomplete-ots',sets.slice(0,5));
 verify([],'unseen-roster');
 verify(history.map(r=>({...r,teamHash:'d'.repeat(64)})),'unmatched-team-version');
 verify(history.slice(1),'insufficient-rooms');
 verify(history.map((r,i)=>i<4?{...r,foe:names(2,3)}:r),'no-dominant-opening');
 verify(history.map((r,i)=>i<2?record(true,true):r),'insufficient-baseline-lead');
 verify(history.map((r,i)=>i>=6?record(false,false):r),'insufficient-alternative-lead');
 verify(history.map(r=>({...r,outcome:'tie'})),'insufficient-weighted-gain');
});
test('frozen boundary with three observations each and 60 percent modal share',()=>{
 const modal=[...history.slice(1,4),...history.slice(4,7)];
 const rest=history.slice(0,4).map(r=>({...r,foe:names(0,1)}));
 verify([...modal,...rest],'recommended');
 verify([...modal,...rest,rest[0]],'no-dominant-opening');
 verify([record(false,true),...modal.slice(1),...rest],'insufficient-weighted-gain');
});
