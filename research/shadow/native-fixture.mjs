// Test only. Run an unmodified native baseline battle before any history exists.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {playBattle} from '../../champions-lab/src/engine/battle.ts';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam} from '../../champions-lab/src/engine/sets.ts';
import {tracePlayers,audit} from '../shared/native-evidence.mjs';
import {fingerprint} from '../../arena/roster.mjs';
import {fixture,shadow} from './shadow.mjs';

process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const dex=loadDex(),result={};
for(const trainer of ['Reina','Kaede']){
 const file=trainer==='Reina'?'chimera-control':'commander-control';
 const paste=readFileSync(new URL('../../arena/'+file+'.txt',import.meta.url),'utf8');
 const {myTeam,teamHash}=fixture(trainer);
 const foe=importTeam(paste);
 const a=makePlayer({type:'heuristic'},dex,1), b=makePlayer({type:'heuristic'},dex,2);
 const trace=tracePlayers([a.player,b.player]);
 const game=playBattle({seed:'shadow-fixture-'+trainer,p1:myTeam,p2:foe,players:trace.players,
  assume:[a.assume,b.assume],maxTurns:180});
 assert(audit(game,trace.decisions).valid);
 const baseline=trace.decisions.find(d=>d.request==='preview'&&d.side==='p1').choice;
 const blank=shadow({trainer,paste,seed:1,side:'p1',history:[]});
 assert.equal(blank.baseline,baseline);
 assert.equal(blank.proposal,baseline);
 const own=game.p1.brought.map(i=>myTeam[i].species);
 const opposing=game.p2.leads.map(i=>foe[i].species);
 result[trainer]={file,teamHash,baseline,own,opposing,key:fingerprint(foe),winner:game.winner};
}
console.log(JSON.stringify(result));
