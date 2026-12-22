import assert from 'node:assert/strict';
import {test} from 'node:test';
import {coverage} from './coverage.mjs';
import {panel} from './panel.mjs';

test('coverage counts scoped exact matches and leaves unknown digests unclassified', () => {
  const {key, plan} = panel().fit[0].features;
  const scope = {trainer:'Reina',teamHash:'a'.repeat(64)};
  const row = {...scope,fingerprint:key};
  const rows = [...Array(8).fill(row), {...row,trainer:'Kaede'},
    {...row,teamHash:'b'.repeat(64)}, {...scope,fingerprint:'c'.repeat(64)}];
  const report = coverage(rows,scope);
  assert.equal(report.counts[plan].matchingRooms,8);
  assert.equal(report.unknownRooms,1);
  assert.equal(report.sheetsWithEightRooms,1);
  assert.equal(report.distinctSheets,2);
  assert.equal(JSON.stringify(report).includes(key),false);
});
