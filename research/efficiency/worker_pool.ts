// Experimental only. No production campaign imports this pool.
import {Worker} from 'node:worker_threads';

type Job = {id: number};
type WorkerReply<T> = {type: 'results'; results: T[]} | {type: 'ready'} | {type: 'error'; error: string};

class Slot<T extends Job> {
  readonly ready: Promise<void>;
  readonly worker: Worker;
  private succeed?: (rows: T[]) => void;
  private fail?: (error: Error) => void;
  private error?: Error;
  private started = false;

  constructor(worker: Worker) {
    this.worker = worker;
    this.ready = new Promise((resolve, reject) => {
      this.fail = reject;
      worker.on('message', (message: WorkerReply<T>) => {
        if (message.type === 'ready' && !this.started) {
          this.started = true;
          this.fail = undefined;
          resolve();
        } else if (message.type === 'results' && this.succeed) {
          this.succeed(message.results);
          this.succeed = undefined;
          this.fail = undefined;
        } else {
          this.fault(new Error(message.type === 'error' ? message.error : 'Unexpected worker reply'));
        }
      });
    });
    this.ready.catch(() => {}); // Startup failures are propagated when the pool is awaited.
    worker.on('error', error => this.fault(error));
    worker.on('exit', code => this.fault(new Error('Worker exited with code ' + code)));
  }

  private fault(error: Error) {
    this.error = error;
    this.fail?.(error);
    this.succeed = undefined;
    this.fail = undefined;
  }

  async submit(batch: Job[]): Promise<T[]> {
    await this.ready;
    if (this.error) throw this.error;
    return new Promise((resolve, reject) => {
      this.succeed = resolve;
      this.fail = reject;
      this.worker.postMessage({type: 'jobs', jobs: batch});
    });
  }
}

export class BattleWorkerPool<T extends Job> {
  private readonly slots: Slot<T>[];
  private closed = false;
  private busy = false;

  readonly chunk: number;
  private readonly timeoutMs: number;

  constructor(url: URL, workers: number, chunk: number = 8, timeoutMs: number = 120_000) {
    if (!Number.isSafeInteger(workers) || workers < 1 || !Number.isSafeInteger(chunk) || chunk < 1) {
      throw new RangeError('Workers and chunk size must be positive integers');
    }
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
      throw new RangeError('Worker timeout must be a positive 32-bit integer');
    }
    this.chunk = chunk;
    this.timeoutMs = timeoutMs;
    this.slots = Array.from({length: workers}, () => new Slot<T>(new Worker(url)));
  }

  private async beforeDeadline<TValue>(work: Promise<TValue>, phase: string): Promise<TValue> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Worker ' + phase + ' timed out')), this.timeoutMs);
    });
    try {
      return await Promise.race([work, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  async ready() {
    if (this.closed) throw new Error('Worker pool is closed');
    try {
      await this.beforeDeadline(Promise.all(this.slots.map(slot => slot.ready)), 'startup');
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  async run(jobs: Iterable<Job>): Promise<T[]> {
    if (this.closed || this.busy) throw new Error('Worker pool is closed or already running');
    this.busy = true;
    const source = jobs[Symbol.iterator]();
    const ids = new Set<number>();
    const output: T[] = [];
    let done = false;
    let queued = 0;
    try {
      await this.ready();
      await Promise.all(this.slots.map(async slot => {
        while (!done) {
          const batch: Job[] = [];
          while (batch.length < this.chunk) {
            const next = source.next();
            if (next.done) {
              done = true;
              break;
            }
            if (ids.has(next.value.id)) throw new Error('Duplicate input job ID ' + next.value.id);
            ids.add(next.value.id);
            batch.push(next.value);
          }
          if (!batch.length) break;
          const offset = queued;
          queued += batch.length;
          const results = await this.beforeDeadline(slot.submit(batch), 'batch');
          if (!Array.isArray(results) || results.length !== batch.length) {
            throw new Error('Worker returned incomplete batch');
          }
          for (let i = 0; i < results.length; i++) {
            if (results[i]?.id !== batch[i].id) throw new Error('Worker returned a mismatched job ID');
            output[offset + i] = results[i];
          }
        }
      }));
      return output;
    } catch (error) {
      done = true;
      await this.close();
      source.return?.();
      throw error;
    } finally {
      this.busy = false;
    }
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await Promise.all(this.slots.map(slot => slot.worker.terminate()));
  }
}
