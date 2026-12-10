import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const FORMAT = 'gen9championsvgc2026regmd';
export const tracks = ['discovery-competitive', 'discovery-exploration', 'directed-commander', 'directed-alternative'];

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

export const digest = data => createHash('sha256').update(JSON.stringify(canonical(data))).digest('hex');
export const normalizedId = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
export const executableId = sets => digest(sets);
export const buildId = sets => digest(sets.map(set => digest({...set,moves:[...set.moves].sort()})).sort());
export const compositionId = (sets, baseSpecies) => digest(sets.map(baseSpecies).map(normalizedId).sort());

export function researchSpread(spread) {
  if (!spread || Object.keys(spread).sort().join(',')!=='atk,def,hp,spa,spd,spe') return false;
  const points=Object.values(spread);
  return points.every(value=>Number.isInteger(value)&&value>=0&&value<=32)&&
    points.reduce((sum,value)=>sum+value,0)===66;
}

export function classifyTrack(track, sets, {validate, classifyUsage, baseSpecies}) {
  assert(tracks.includes(track), 'Unknown campaign track');
  const verdict = validate(sets);
  if (!verdict.ok) return {eligible: false, reason: 'illegal', problems: verdict.problems};
  if (track.startsWith('discovery-')) {
    const usage = sets.map(classifyUsage);
    const coherent = usage.every(row => row.status !== 'incoherent');
    const measured = usage.every(row => row.status === 'active');
    return {eligible: track === 'discovery-competitive' ? coherent && measured : !measured, usage};
  }
  const names = sets.map(baseSpecies).map(normalizedId);
  const tatsugiri = names.indexOf('tatsugiri');
  const pair = names.includes('dondozo') && tatsugiri !== -1;
  const commander = pair && normalizedId(sets[tatsugiri].ability) === 'commander';
  return {eligible: pair && (track === 'directed-commander' ? commander : !commander)};
}

function persist(file, record) {
  const temp = fs.mkdtempSync(path.join(path.dirname(file), '.pending-'));
  try {
    const sealed = path.join(temp, 'record.json');
    fs.writeFileSync(sealed, JSON.stringify(record, null, 2) + '\n', {mode: 0o600, flush:true});
    // Publishing a complete file with a no-replace link avoids concurrent writers overwriting a step.
    fs.linkSync(sealed, file);
  } finally {
    fs.rmSync(temp, {recursive: true, force: true});
  }
}

export function openJournal(directory, config, artifacts={}) {
  fs.mkdirSync(directory, {recursive: true});
  const blobDirectory=path.join(directory,'inputs');
  fs.mkdirSync(blobDirectory,{recursive:true});
  const blobs=Object.fromEntries(Object.entries(artifacts).map(([name,value])=>[name,digest(value)]));
  const inputs={config,blobs};
  const fingerprint=digest(inputs);
  for (const [name,value] of Object.entries(artifacts)) {
    const file=path.join(blobDirectory,blobs[name]+'.json');
    try { persist(file,value); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    assert.equal(digest(JSON.parse(fs.readFileSync(file,'utf8'))),blobs[name],'Altered campaign input blob');
  }
  const manifest = path.join(directory, 'manifest.json');
  try { persist(manifest, {fingerprint, inputs}); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const stored = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert(stored.fingerprint === fingerprint && digest(stored.inputs) === fingerprint, 'Stale or altered campaign inputs');
  const file = sequence => path.join(directory, 'step-' + String(sequence).padStart(6, '0') + '.json');
  const records = fs.readdirSync(directory).filter(name => /^step-\d{6}\.json$/.test(name)).sort();
  let head = null;
  for (const [sequence, name] of records.entries()) {
    assert.equal(name, path.basename(file(sequence)), 'Incomplete checkpoint chain');
    const {id, ...entry} = JSON.parse(fs.readFileSync(file(sequence), 'utf8'));
    assert(id === digest(entry) && entry.fingerprint === fingerprint && entry.sequence === sequence &&
      entry.previous === (head?.id ?? null), 'Invalid checkpoint chain');
    head = {id, ...entry};
  }
  return {
    head,
    fingerprint,
    append(payload) {
      const sequence = (head?.sequence ?? -1) + 1;
      const entry = {fingerprint, sequence, previous: head?.id ?? null, payload};
      const record = {id: digest(entry), ...entry};
      persist(file(sequence), record);
      head = record;
      return record;
    },
  };
}

export function splitTournamentRows(rows, trainingBefore, developmentBefore) {
  const splits = {training: [], development: [], holdout: []};
  const seen = new Map();
  const crossSplitDuplicates = [];
  const byBuild = new Map();
  for (const row of [...rows].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const split = row.date < trainingBefore ? 'training' : row.date < developmentBefore ? 'development' : 'holdout';
    const assigned = seen.get(row.compositionId);
    if (assigned && assigned !== split) {
      crossSplitDuplicates.push({id: row.id, compositionId: row.compositionId, split, firstSplit: assigned});
      continue;
    }
    seen.set(row.compositionId, split);
    const key = split + ':' + row.buildId;
    const existing = byBuild.get(key);
    if (existing) existing.occurrences.push(row.source);
    else {
      const entry = {...row, weight: 1, occurrences: [row.source]};
      splits[split].push(entry);
      byBuild.set(key, entry);
    }
  }
  return {splits, crossSplitDuplicates};
}

// A new certification run has a new receipt ID. Resume depends on the
// executable inputs and outputs, which must remain identical across runs.
export function stableCertification(certificate, compile) {
  assert(certificate.passed===true && certificate.format===FORMAT &&
    certificate.resultReceipts?.battle && compile.passed===true && compile.stage==='compile' &&
    compile.runId===certificate.runId && compile.fingerprint===certificate.fingerprint &&
    compile.evidence.exitStatus===0 && Object.keys(compile.evidence.outputs).length>0,
  'Require matching successful migration and compile evidence');
  assert([certificate.fingerprint,certificate.dexManifestSha256,certificate.battleManifestSha256]
    .every(value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)),
  'Require hashed dex and battle provenance');
  return {
    fingerprint: certificate.fingerprint,
    dex: certificate.dexManifestSha256, battle: certificate.battleManifestSha256,
    compiler: compile.evidence.nodeVersion, outputs: compile.evidence.outputs,
  };
}
