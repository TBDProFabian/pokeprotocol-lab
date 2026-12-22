// Exploratory laptop calibration. Public panels only, no live client or ledger.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {playBattle,seedFrom} from '../../champions-lab/src/engine/battle.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {unitOf,analyzePreview} from '../../champions-lab/src/engine/policy/preview.ts';
import {importTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {hash32,rng} from '../../champions-lab/src/engine/stats.ts';
import {fixture} from '../shadow/shadow.mjs';
import {audit,tracePlayers} from '../shared/native-evidence.mjs';
import {panel} from '../archetype/panel.mjs';

process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const read = path => JSON.parse(fs.readFileSync(path,'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const certificate = read('reports/md/migration-certification.json');
assert.equal(certificate.passed,true);
const dex = loadDex();
const {myTeam,teamHash} = fixture('Reina','antimeta');
assert.deepEqual(myTeam.slice(0,2).map(s => s.species),['Dondozo','Tatsugiri-Droopy']);
const arms = [1.7,1,0.5,0.25,0,'dynamic'];
const foes = Object.values(panel()).flat();
assert.equal(new Set(foes.map(f => f.features.baseKey)).size,66);
const battles = new Set(), players = new Set();
function reserve(foe,index) {
  const key = ['lead-v1',foe.phase,foe.index,index].join('|');
  for (let retry=0; retry<100; retry++) {
    const seed = retry ? key+'|retry|'+retry : key;
    const tuple = seedFrom(seed).join(',');
    const us = hash32(seed+'us'), them = hash32(seed+'them');
    if (battles.has(tuple) || players.has(us) || players.has(them) || us===them) continue;
    battles.add(tuple);
    players.add(us);
    players.add(them);
    return {seed,us,them,flip:index%2===1};
  }
  throw Error('seed collision');
}
const schedule = foes.map(foe => Array.from({length:10},(_,i)=>reserve(foe,i)));
assert.equal(battles.size,660);
assert.equal(players.size,1320);
const key = digest([certificate,teamHash,foes,schedule,fs.readFileSync(new URL(import.meta.url),'utf8'),
  fs.readFileSync('champions-lab/src/engine/policy/preview.ts','utf8')]);
const encode = order => 'team '+order.map(i=>i+1).join('');
function choices(oppTeam,spec) {
  const preview = analyzePreview(dex,{myTeam,oppTeam},rng(spec.us)());
  const four = preview.chosen.toSorted((a,b)=>a-b);
  const check = oppTeam.map(s=>unitOf(dex,s,true)).some(u=>
    u.moves.some(m=>['haze','clearsmog','psychup'].includes(m)) ||
    u.ability==='unaware' || /^mirror ?herb$/i.test(u.set.item));
  const value = check ? 0.22 : 0.48;
  const baseline = encode(preview.chosen);
  return arms.map(arm=>{
    // Dynamic removes the opening bonus against recognized checks, uses 0.5 elsewhere.
    const multiplier = arm==='dynamic' ? (check ? 0 : 0.5) : arm;
    const ranked = preview.leadScores.map(({pair,score})=>{
      const commander = pair.includes(0) && pair.includes(1);
      return {pair,score:commander ? score+(multiplier-1.7)*value : score};
    });
    ranked.sort((a,b)=>b.score-a.score || a.pair[0]-b.pair[0] || a.pair[1]-b.pair[1]);
    const leads = ranked[0].pair;
    const order = [...leads,...four.filter(i=>!leads.includes(i))];
    assert.deepEqual(order.toSorted((a,b)=>a-b),four);
    if (arm===1.7) assert.equal(encode(order),baseline);
    return {order,baseline};
  });
}
function play(oppTeam,spec,{order,baseline}) {
  const us = makePlayer({type:'heuristic'},dex,spec.us);
  const them = makePlayer({type:'heuristic'},dex,spec.them);
  const original = us.player.preview.bind(us.player);
  us.player.preview = info => {
    assert.equal(original(info),baseline);
    return encode(order);
  };
  const [a,b] = spec.flip ? [them,us] : [us,them];
  const trace = tracePlayers([a.player,b.player]);
  const game = playBattle({seed:spec.seed,p1:spec.flip?oppTeam:myTeam,p2:spec.flip?myTeam:oppTeam,
    players:trace.players,assume:[a.assume,b.assume],maxTurns:180});
  const evidence = audit(game,trace.decisions);
  assert(evidence.valid,JSON.stringify(evidence));
  const side = spec.flip ? 'p2' : 'p1';
  assert.equal(game.seed,spec.seed);
  assert.deepEqual(game[side].brought,order);
  assert.deepEqual(game[side].leads,order.slice(0,2));
  return {choice:encode(order),win:game.winner===side,attempts:evidence.attempts,
    opponent:game[spec.flip?'p1':'p2'].brought};
}
function evaluate(i) {
  const paste = foes[i].rows.map(([mon,item,ability,nature,moves])=>
    mon+' @ '+item+'\nAbility: '+ability+'\nLevel: 50\n'+nature+' Nature\n- '+moves.join('\n- ')).join('\n\n');
  const team = importTeam(paste);
  for (const s of team) s.evs=unitOf(dex,s,true).set.evs;
  assert(validateTeam(team).ok);
  return schedule[i].map(spec=>{
    const games = choices(team,spec).map(option=>play(team,spec,option));
    const seen = new Map();
    for (const game of games) {
      assert.deepEqual(game.opponent,games[0].opponent);
      if (seen.has(game.choice)) assert.deepEqual(game,seen.get(game.choice));
      seen.set(game.choice,game);
    }
    return games;
  });
}
const dir='reports/lead-v1';
fs.mkdirSync(dir,{recursive:true});
function checkpoint(i,allowRun) {
  const path=dir+'/'+i+'.json';
  if (allowRun && !fs.existsSync(path)) {
    const body={key,i,rows:evaluate(i)};
    const tmp=path+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify({body,checksum:digest(body)}),{flush:true});
    fs.renameSync(tmp,path);
    console.log('Completed roster',i+1,'of 66');
  }
  const {body,checksum}=read(path);
  assert.equal(body.key,key);
  assert.equal(body.i,i);
  assert.equal(digest(body),checksum);
  assert.equal(body.rows.length,10);
  assert(body.rows.every(row=>row.length===arms.length));
  return body.rows;
}
const mode=process.argv[2];
if (mode==='report') {
  const rows=foes.flatMap((_,i)=>checkpoint(i,false));
  const report=arms.map((arm,j)=>{
    const count=predicate=>rows.filter(row=>predicate(row[j],row[0])).length;
    const wins=count(g=>g.win);
    return {arm,wins,losses:rows.length-wins,commander:count(g=>g.choice.startsWith('team 12')),
      changed:count((g,b)=>g.choice!==b.choice),gains:count((g,b)=>g.win&&!b.win),
      regressions:count((g,b)=>!g.win&&b.win)};
  });
  console.table(report);
  console.log('Audited attempts',rows.flat().reduce((sum,g)=>sum+g.attempts,0));
} else if (mode==='smoke') {
  checkpoint(0,true);
} else {
  assert(['0','1','2'].includes(mode));
  for (let i=Number(mode);i<foes.length;i+=3) checkpoint(i,true);
}
