import {test} from 'node:test';
import assert from 'node:assert/strict';
import {panel} from './panel.mjs';
import {decide, roles, select, validate, gate} from './memory.mjs';

const folds = panel();
const opponent = folds.test[0];
const {plan, key} = opponent.features;
const sheet = opponent.rows.map(([species,item,ability,,moves]) => ({species,item,ability,moves}));
const scope = {trainer:'Reina', teamHash:'a'.repeat(64)};
const info = {myTeam:sheet, oppTeam:sheet};
const blocks = start => Array.from({length:8}, (_,i) => ({
  ...scope, plan, source:'synthetic-native-v1', audited:true,
  baseKey:String(start + Math.floor(i/2)).padStart(64,'0'),
  side:i%2 ? 'p2' : 'p1',
  wins:Object.fromEntries(roles.map(role => [role, role === '34']))
}));
const fit = blocks(1);
const held = blocks(5);
const selected = select(scope,plan,fit);
const model = validate(scope,plan,fit,held,selected);
const run = (history=[], entry=model) => decide('team 1234',info,scope,history,[entry]);
const names = (...indices) => indices.map(i => sheet[i].species);
const history = fit.map((_,i) => ({
  ...scope, fingerprint:key, foe:names(1,3),
  own:i<4 ? names(0,1) : names(0,2), outcome:i<4 ? 'loss' : 'win'
}));

test('frozen folds have unique base rosters and full sheets', () => {
  assert.deepEqual(Object.values(folds).map(rows => rows.length),[22,9,35]);
  for (const field of ['key','baseKey'])
    assert.equal(new Set(Object.values(folds).flat().map(row => row.features[field])).size,66);
});
test('qualified unseen transfer preserves the four and excludes its own sources', () => {
  assert.equal(run().choice,'team 3412');
  assert.equal(run([],{...model,sources:model.sources.with(0,opponent.features.baseKey)}).reason,'source-roster');
});
test('supported exact lead has precedence', () => {
  assert.equal(run(history).choice,'team 1324');
});
test('exact veto and ambiguous opening both retain baseline', () => {
  const veto = run(history.map(row => ({...row,outcome:'win'})));
  assert.equal(veto.reason,'insufficient-weighted-gain');
  assert.equal(veto.choice,'team 1234');
  const split = history.map((row,i) => i<4 ? row : {...row,foe:names(0,2)});
  assert.equal(run(split).reason,'no-dominant-opening');
});
test('trainer and team versions are isolated', () => {
  for (const change of [{trainer:'Kaede'},{teamHash:'b'.repeat(64)}])
    assert.equal(run([],{...model,...change}).choice,'team 1234');
});
test('overlap, missing sides and unaudited blocks fail', () => {
  assert.throws(() => validate(scope,plan,fit,fit,selected),/leakage/);
  assert.throws(() => select(scope,plan,fit.slice(1)),/incomplete/);
  assert.throws(() => select(scope,plan,fit.with(0,{...fit[0],audited:false})),/invalid/);
});
test('sparse and adverse validation cannot promote a fit winner', () => {
  assert.equal(gate(model.fit,{pairs:0,gains:0,losses:0}),'need-validation-rosters');
  assert.equal(gate(model.fit,{pairs:4,gains:1,losses:1}),'validation-veto');
  assert.equal(run([],{...model,validation:null}).choice,'team 1234');
});
