// Copy this script and worker_pool.ts into the pinned engine's scripts/ directory.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import {serialize} from 'node:v8';
import {BattleWorkerPool} from './worker_pool.ts';
import {runBattles, type BattleJob, type CompactResult} from '../src/engine/runner.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
import {loadDex} from '../src/engine/load.ts';
import {playJob} from '../src/engine/job.ts';
import {HeuristicPlayer} from '../src/engine/policy/heuristic.ts';
import {FORMAT_ID, PINS} from '../src/engine/pins.ts';

const [mode, count, waveSize = '32', waves = '2'] = process.argv.slice(2);
const workers = Number(count);
const size = Number(waveSize);
const waveCount = Number(waves);
assert(Number.isSafeInteger(waveCount) && waveCount >= 1 && waveCount <= 8, 'wave count must be between 1 and 8');
assert(['baseline','persistent','profile'].includes(mode), 'mode must be baseline, persistent or profile');
assert([1,2,4].includes(workers), 'worker count must be 1, 2 or 4');
assert(Number.isSafeInteger(size) && size >= 8 && size <= 128, 'wave size must be between 8 and 128');
assert.equal(process.env.LAB_NO_FASTPATH, '1');
assert(!fs.existsSync('data/field.json'), 'Use a certified engine without an active field file');
const candidatePath = process.env.POKEPROTOCOL_BENCH_TEAM;
const candidateBytes = candidatePath ? fs.readFileSync(candidatePath) : undefined;
const candidate = candidateBytes ? importTeam(candidateBytes.toString()) : undefined;
if (candidate) assert(validateTeam(candidate).ok, 'Benchmark candidate is not legal');
const maxMemoryMiB = Number(process.env.POKEPROTOCOL_BENCH_MAX_MIB ?? '0');
assert(Number.isSafeInteger(maxMemoryMiB) && maxMemoryMiB >= 0, 'Invalid benchmark RSS limit');
const field = fs.readFileSync('../data/md/synthetic-seeds.json');
const {format, observed, teams} = JSON.parse(field.toString());
assert.equal(format, FORMAT_ID);
assert.equal(observed, false);
const training = teams.filter(team => !team.holdout);
assert(training.length >= 2);

function* workload(wave: number): Generator<BattleJob> {
  for (let id = 0; id < size; id++) {
    const i = (wave + id) % training.length;
    const j = (i + 1 + Math.floor(id / training.length)) % training.length;
    const a = candidate ?? training[i].sets;
    const b = training[j].sets;
    const swapped = id % 2 === 1;
    yield {
      id, p1: swapped ? b : a, p2: swapped ? a : b,
      p1Player: {type: 'heuristic'}, p2Player: {type: 'heuristic'},
      seed: 'efficiency-v1:' + wave + ':' + id, keepLog: true,
    };
  }
}

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const rounded = (value: number) => Math.round(value * 100) / 100;
const cap = '/sys/fs/cgroup/cpu.max';
const common = {
  mode, workers, jobsPerWave: size, chunk: 8, maxMemoryMiB, hashExcludes: ['|t:|'],
  manifest: {format, pins: PINS, field: hash(field), candidate: candidateBytes ? hash(candidateBytes) : null, dex: hash(fs.readFileSync('data/dex.json'))},
  environment: {
    cpuQuota: fs.existsSync(cap) ? fs.readFileSync(cap, 'utf8').trim() : 'unavailable',
    visibleCPUs: os.availableParallelism(), platform: process.platform, node: process.version,
  },
};

function peakRssKiB() {
  const peak = process.resourceUsage().maxRSS;
  assert(!maxMemoryMiB || peak <= maxMemoryMiB * 1024, 'Benchmark exceeded the peak RSS budget');
  return peak;
}

function summarize(results: CompactResult[]) {
  assert.equal(results.length, size);
  for (const [id, result] of results.entries()) assert.equal(result?.id, id);
  return {
    // Showdown's t: protocol records are wall-clock timestamps. Retain every battle event.
    sha256: hash(JSON.stringify(results.map(result => ({
      ...result, log: result.log?.filter(line => !line.startsWith('|t:|')),
    })))),
    wins: results.filter(result => result.endedBy === 'win').length,
    ties: results.filter(result => result.endedBy === 'tie').length,
    capped: results.filter(result => result.endedBy === 'turncap').length,
    invalid: results.reduce((total, result) => total + result.p1.stats.invalid + result.p2.stats.invalid, 0),
  };
}

if (mode === 'profile') {
  const measure = {preview: {calls: 0, ms: 0}, choose: {calls: 0, ms: 0}};
  const {preview, choose} = HeuristicPlayer.prototype;
  HeuristicPlayer.prototype.preview = function (info) {
    const start = performance.now();
    try { return preview.call(this, info); }
    finally { measure.preview.calls++; measure.preview.ms += performance.now() - start; }
  };
  HeuristicPlayer.prototype.choose = function (view) {
    const start = performance.now();
    try { return choose.call(this, view); }
    finally { measure.choose.calls++; measure.choose.ms += performance.now() - start; }
  };
  const dex = loadDex();
  const jobs = Array.from(workload(0));
  const start = performance.now();
  const results = jobs.map(job => playJob(dex, undefined, job));
  const wallMs = rounded(performance.now() - start);
  // v8.serialize measures payload size and encode cost, separate from worker structured-clone wall time.
  const serializeStart = performance.now();
  let bytes = 0;
  for (let i = 0; i < size; i += 8) {
    bytes += serialize(jobs.slice(i, i + 8)).byteLength;
    bytes += serialize(results.slice(i, i + 8)).byteLength;
  }
  console.log(JSON.stringify({
    ...common, wallMs, phases: measure, serializationProxy: {bytes, ms: rounded(performance.now() - serializeStart)},
    maxRssKiB: peakRssKiB(), ...summarize(results),
  }));
} else {
  const start = performance.now();
  const pool = mode === 'persistent'
    ? new BattleWorkerPool<CompactResult>(new URL('../src/engine/worker.ts', import.meta.url), workers) : undefined;
  let startupMs: number | null = null;
  const batches = [];
  try {
    if (pool) {
      await pool.ready();
      startupMs = rounded(performance.now() - start);
    }
    for (let wave = 0; wave < waveCount; wave++) {
      const begin = performance.now();
      const cpu = process.cpuUsage();
      const results = pool ? await pool.run(workload(wave)) : await runBattles(Array.from(workload(wave)), {workers});
      const used = process.cpuUsage(cpu);
      batches.push({wave, wallMs: rounded(performance.now() - begin),
        cpuMs: rounded((used.user + used.system) / 1000), ...summarize(results)});
    }
  } finally {
    await pool?.close();
  }
  console.log(JSON.stringify({...common, startupMs, totalWallMs: rounded(performance.now() - start),
    maxRssKiB: peakRssKiB(), batches}));
}
