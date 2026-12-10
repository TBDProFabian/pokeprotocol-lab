// Run under champions-lab/scripts after the migration gate installs its evidence overlay.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS} from '../src/engine/vendor.ts';
import {importTeam} from '../src/engine/sets.ts';
import {playBattle} from '../src/engine/battle.ts';
import {RandomPlayer} from '../src/engine/policy/random.ts';

process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const team=importTeam(fs.readFileSync('../teams/md-genesis-a.txt','utf8'));
const battle=(player=new RandomPlayer(12))=>playBattle({
 p1:team,p2:team,players:[player,new RandomPlayer(24)],seed:'fidelity-fault',maxTurns:0,
});
const capped=battle().evidence!;
assert.equal(capped.termination,'turn-cap');
assert(capped.selectionVerified);

class BrokenPreview extends RandomPlayer {
 preview(){return 'team unknown';}
}
const invalid=battle(new BrokenPreview(12)).evidence!;
assert(invalid.events.some(event=>event.kind==='rejected'&&!event.accepted));
assert(invalid.events.some(event=>event.kind==='fallback'));
assert.equal(invalid.selectionVerified,false);

const choose=PS.Battle.prototype.choose;
PS.Battle.prototype.choose=function(side,choice){
 const result=choose.call(this,side,choice);
 // Induce missing active requests after a successful two-sided team preview.
 if(result&&this.requestState!=='teampreview')for(const player of this.sides)player.activeRequest=null;
 return result;
};
try{
 const stalled=playBattle({
  p1:team,p2:team,players:[new RandomPlayer(12),new RandomPlayer(24)],seed:'fidelity-stall',
 }).evidence!;
 assert.equal(stalled.termination,'no-progress');
 assert(stalled.selectionVerified);
}finally{PS.Battle.prototype.choose=choose;}

console.log(JSON.stringify({passed:true,cases:['turn-cap','preview-rejection-and-fallback','no-progress']}));
