import assert from 'node:assert/strict';
import test from 'node:test';
import {BattleWorkerPool} from './worker_pool.ts';

const url = new URL('./test_worker.ts', import.meta.url);

test('streamed jobs preserve input order over multiple waves', async () => {
  const pool = new BattleWorkerPool<{id: number; value: number}>(url, 2, 1);
  try {
    function* jobs() {
      yield {id: 7, delay: 50};
      yield {id: 10};
      yield {id: 2};
    }
    const expected = [{id: 7, value: 14}, {id: 10, value: 20}, {id: 2, value: 4}];
    assert.deepEqual(await pool.run(jobs()), expected);
    assert.deepEqual(await pool.run(jobs()), expected);
    assert.deepEqual(await pool.run([]), []);
  } finally {
    await pool.close();
  }
});

for (const [mode, expected] of [
  ['crash', /exited with code/],
  ['missing', /incomplete batch/],
  ['wrong', /mismatched job ID/],
] as const) {
  test('rejects whole wave when a worker returns ' + mode, async () => {
    const pool = new BattleWorkerPool(url, 2, 1);
    await assert.rejects(pool.run([{id: 1, mode}, {id: 2, delay: 200}]), expected);
    await assert.rejects(pool.run([{id: 3}]), /closed/);
  });
}

test('duplicate IDs never return partial results', async () => {
  const pool = new BattleWorkerPool(url, 2, 1);
  await assert.rejects(pool.run([{id: 1}, {id: 1}]), /Duplicate input/);
});

test('startup timeout releases all silent workers', async () => {
  const silent = new URL('data:text/javascript,import {parentPort} from "node:worker_threads";parentPort.on("message",()=>{});');
  const pool = new BattleWorkerPool(silent, 2, 1, 200);
  await assert.rejects(pool.ready(), /startup timed out/);
  await assert.rejects(pool.run([{id: 3}]), /closed/);
});

test('batch timeout releases a worker that stays alive without answering', async () => {
  const pool = new BattleWorkerPool(url, 2, 1, 1000);
  await pool.ready();
  await assert.rejects(pool.run([{id: 1, mode: 'silent'}, {id: 2}]), /batch timed out/);
  await assert.rejects(pool.run([{id: 3}]), /closed/);
});
