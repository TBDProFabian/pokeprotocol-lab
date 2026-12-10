import {parentPort} from 'node:worker_threads';

parentPort!.on('message', ({jobs}) => {
  const first = jobs[0];
  if (first.mode === 'crash') process.exit(22);
  if (first.mode === 'silent') return;
  const results = jobs.map(job => ({id: job.id, value: job.id * 2}));
  if (first.mode === 'missing') results.pop();
  if (first.mode === 'wrong') results[0].id = -1;
  setTimeout(() => parentPort!.postMessage({type: 'results', results}), first.delay ?? 0);
});
parentPort!.postMessage({type: 'ready'});
