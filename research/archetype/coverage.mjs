// Offline aggregate counts only. Fingerprints cannot reconstruct a missing sheet.
import {pathToFileURL} from 'node:url';
import {loadHistory} from '../adaptive/preview.mjs';
import {panel} from './panel.mjs';
import {plans} from './classify.mjs';

export function coverage(history = [], scope = null) {
  const folds = panel();
  const known = new Map();
  const counts = Object.fromEntries(plans.map(plan => [plan, {
    fit: 0, validation: 0, test: 0, matchingRooms: 0
  }]));
  for (const [phase, rows] of Object.entries(folds)) {
    for (const {features} of rows) {
      known.set(features.key, features.plan);
      counts[features.plan][phase]++;
    }
  }
  let unknownRooms = 0;
  const repeats = new Map();
  for (const row of history) {
    if (!scope || row.trainer !== scope.trainer || row.teamHash !== scope.teamHash) continue;
    const plan = known.get(row.fingerprint);
    if (plan) counts[plan].matchingRooms++;
    else unknownRooms++;
    repeats.set(row.fingerprint, (repeats.get(row.fingerprint) ?? 0) + 1);
  }
  return {
    counts, unknownRooms, distinctSheets: repeats.size,
    sheetsWithEightRooms: [...repeats.values()].filter(n => n >= 8).length
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.log(JSON.stringify(coverage().counts, null, 2));
  } else {
    try {
      const [trainer, profile, path] = args;
      if (args.length !== 3 || path.startsWith('-') || process.env.CI || process.env.GITHUB_ACTIONS)
        throw Error();
      const {fixture} = await import('../shadow/shadow.mjs');
      const {teamHash} = fixture(trainer, profile);
      const history = loadHistory(path);
      if (!Array.isArray(history)) throw Error();
      console.log(JSON.stringify(coverage(history, {trainer, teamHash}), null, 2));
    } catch {
      console.error('Unable to inspect local checkpoint. Check trainer, profile and ledger.');
      process.exitCode = 1;
    }
  }
}
