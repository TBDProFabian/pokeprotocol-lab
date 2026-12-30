import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {FORMAT_ID} from '../../champions-lab/src/engine/pins.ts';
import {seedFrom,forkFor} from '../../champions-lab/src/engine/battle.ts';
import {buildView} from '../../champions-lab/src/engine/view.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam} from '../../champions-lab/src/engine/sets.ts';
import {projection,stable,propose} from './search.mjs';
const dex=loadDex(),team=importTeam(fs.readFileSync('research/offline/weekend-seed.txt','utf8'));
const agent=makePlayer({type:'heuristic',temperature:0},dex,1);
function battle(bench,spread,seed){
 const b=new PS.Battle({formatid:FORMAT_ID,seed:seedFrom(seed)});
 const enemy=structuredClone(team);
 if(spread)enemy[0].evs={hp:32,atk:0,def:2,spa:0,spd:0,spe:32};
 b.setPlayer('p1',{name:'p1',team:structuredClone(team)});
 b.setPlayer('p2',{name:'p2',team:enemy});
 assert(b.choose('p1','team 1234'));assert(b.choose('p2','team '+bench));assert.equal(b.turn,1);
 return b;
}
const a=battle('1234',false,'audit-A'),b=battle('1256',true,'audit-B');
const view=x=>buildView(x,'p1',agent.assume);
const va=view(a),vb=view(b),pa=projection(va),pb=projection(vb);
assert.equal(stable(pa),stable(pb),'hidden bench/spread/seed modified public projection');
const legacy=x=>forkFor(x,'p1',agent.assume).make('common');
const bench=x=>x.getSide('p1').foe.pokemon.slice(2).map(p=>p.species.name);
const legacyBench=[bench(legacy(a)),bench(legacy(b))];
assert.notDeepEqual(legacyBench[0],legacyBench[1],'legacy fork did not retain differing hidden reserves');
const base=agent.player.choose(va);
const first=propose(va,base,dex),second=propose(vb,base,dex);
assert.deepEqual(first,second,'public search depends on hidden reserves/stats/seed');
assert(first.traces?.length>=16,JSON.stringify({first}));
const c=battle('1234',false,'audit-C');
const pv=()=>buildView(c,'p2',agent.assume);
const before=pv(),beforeProjection=projection(before),base2=agent.player.choose(before);
const recBefore=propose(before,base2,dex);
const pending=agent.player.choose(buildView(c,'p1',agent.assume));
assert(c.choose('p1',pending));assert.equal(c.turn,1);
const after=pv();assert.equal(stable(beforeProjection),stable(projection(after)),'pending choice changed projection');
const oldPending=forkFor(c,'p2',agent.assume).make('common').getSide('p1').choice.actions.map(a=>a.choice);
assert(oldPending.length>0,'legacy fork did not preserve pending choice');
const recAfter=propose(after,base2,dex);
assert.deepEqual(recBefore,recAfter,'public search depends on pending opponent choice');
assert(recAfter.traces?.length>=16,JSON.stringify({recAfter}));
const report={passed:true,legacyHiddenReserveRetention:true,legacyPendingChoiceRetention:true,legacyBench,oldPending,
 differentialFixtures:['different hidden reserves, opponent stat allocation, RNG seed','opponent choice pending vs not pending'],publicOutputsIdentical:true,
 traces:[first.traces.length,recAfter.traces.length],publicRoots:[first.root,recAfter.root],
 scope:'Turn-one reconstruction only. Not a proof for later turns or generic View/fork safety. No production or live authorization.'};
fs.mkdirSync('reports/public-lookahead',{recursive:true});
fs.writeFileSync('reports/public-lookahead/audit.json',JSON.stringify(report)+'\n',{flag:'wx'});
console.log('PUBLIC_AUDIT',JSON.stringify(report));
