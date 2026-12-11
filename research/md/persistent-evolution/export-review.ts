import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {exportTeam, importTeam, packTeam} from '../src/engine/sets.ts';

const [record, directory] = process.argv.slice(2);
const {id, payload} = JSON.parse(fs.readFileSync(record, 'utf8'));
assert.equal(payload.phase, 'review');
for (const [role, teamId] of Object.entries({incumbent: payload.incumbent, challenger: payload.candidate})) {
  const {sets} = payload.teams.find(team => team.id === teamId);
  const paste = exportTeam(sets);
  assert.equal(packTeam(importTeam(paste)), packTeam(sets), 'Import changed the packed executable');
  fs.writeFileSync(path.join(directory, role + '.txt'), paste, {flag: 'wx'});
}
fs.writeFileSync(path.join(directory, 'review.json'), JSON.stringify({id, ...payload}, null, 2) + '\n', {flag: 'wx'});
