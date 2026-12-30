import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {FORMAT_ID} from '../../champions-lab/src/engine/pins.ts';
import {seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam} from '../../champions-lab/src/engine/sets.ts';
import {analyzeOpening} from './adapter.mjs';
import {propose} from '../joint-plans/search.mjs';
const dex=loadDex(),team=importTeam(fs.readFileSync('research/offline/weekend-seed.txt','utf8'));
const agent=makePlayer({type:'heuristic',temperature:0},dex,1);
function opening(bench){
 const b=new PS.Battle({formatid:FORMAT_ID,seed:seedFrom('shadow-'+bench)});
 for(const side of ['p1','p2'])b.setPlayer(side,{name:side,team:structuredClone(team)});
 assert(b.choose('p1','team 1634'));assert(b.choose('p2','team '+bench));
 return buildView(b,'p1',agent.assume);
}
const v=opening('1234'),base=agent.player.choose(v),original=propose(v,base,dex);
const off=analyzeOpening(v,base,dex),on=analyzeOpening(v,base,dex,'shadow');
assert.equal(off.diagnostic,null);assert.equal(on.diagnostic.status,'ok');
assert.deepEqual(off.decision,original);assert.deepEqual(on.decision,original);
assert.deepEqual(on,analyzeOpening(opening('1256'),base,dex,'shadow'));
console.log('Native parity and hidden reserve checks passed');
