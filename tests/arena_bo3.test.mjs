import test from 'node:test';
import assert from 'node:assert/strict';
import {SupervisedSet} from '../arena/bo3-state.mjs';

test('one active room, same-room reconnect and idempotent delayed terminal frames', () => {
  const set = new SupervisedSet('authorized');
  const event = (game, room) => ({game, room, setId:'authorized'});
  set.admit(event(1,'one'));
  set.admit(event(1,'one'));
  assert.throws(() => set.admit(event(2,'two')), /transition/);
  set.finish({...event(1,'one'), outcome:'win'});
  set.admit(event(2,'two'));
  set.finish({...event(1,'one'), outcome:'win'});
  assert.equal(set.activeRoom, 'two');
  assert.throws(() => set.finish({...event(1,'one'), outcome:'loss'}), /Contradictory/);
  set.finish({...event(2,'two'), outcome:'win'});
  assert.deepEqual(set.score, {wins:2, losses:0});
  assert.equal(set.outcome,'win');
  assert.throws(() => set.admit(event(3,'three')), /transition/);
});

test('unknown sets, unadmitted terminal frames and ambiguous ties fail closed', () => {
  const set = new SupervisedSet('authorized');
  assert.throws(() => set.admit({setId:'foreign',game:1,room:'one'}), /Unexpected set/);
  assert.throws(() => set.finish({setId:'authorized',room:'one',outcome:'win'}), /active room/);
  for (let game = 1; game <= 3; game++) {
    const input = {setId:'authorized',game,room:'room-'+game};
    set.admit(input);
    set.finish({...input,outcome:'tie'});
  }
  assert.equal(set.outcome,'unresolved');
});
