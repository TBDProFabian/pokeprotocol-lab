import assert from 'node:assert/strict';
import {FORMAT} from './core.mjs';

export const LIMITLESS = 'https://play.limitlesstcg.com/api';
const START = Date.parse('2026-12-02T02:00:00Z');
// Limitless can publish gendered display names (e.g. Indeedee ♀) alongside explicit form ids.
// Showdown's punctuation normalization erases those symbols, so never pass them through as names.
export function publicSpeciesName(record) {
  const name=record.species ?? record.name ?? record.id;
  if(typeof name==='string' && /[♀♂]/u.test(name)){
    const id=String(record.id??'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const stem=name.toLowerCase().replace(/[^a-z0-9]/g,'');
    const female=name.includes('♀');
    assert(!(female&&name.includes('♂')) &&
      (female?id===stem+'f':id===stem+'m'||id===stem), 'conflicting or missing gendered species id');
    return record.id;
  }
  return name;
}

export const validEventId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

export function mdEvent(event, asOf) {
  const when = Date.parse(event.date);
  const name = String(event.name ?? '');
  const explicit = event.format === FORMAT ||
    (/\bchampions\b/i.test(name) && /\b(?:reg(?:ulation)?(?:\s+set)?\s+)?m[- ]d\b/i.test(name));
  const vegas = /^2026-12-0[456]/.test(event.date) && /\blas vegas\b/i.test(name) && /\bregionals?\b/i.test(name);
  const conflicting = /\bm[-–/][a-ce-z]\b|\bsingles?\s+(?:battle[s]?|format|ladder)\b|\b(?:custom rules?|draft league|monotype|random battles?)\b/i.test(name.replace(/\b(?:no|without) custom rules?\b/gi,'')) ||
    (Array.isArray(event.customRules)?event.customRules.length>0:Boolean(event.customRules)) ||
    (event.format!=null&&event.format!==FORMAT);
  return validEventId(event.id) && explicit && !conflicting && !vegas && event.finished !== false &&
    Number.isInteger(event.players) && event.players >= 2 && when >= START && when < Date.parse(asOf);
}

export function topHalf(event, standings) {
  assert(Array.isArray(standings), 'Standings must be an array');
  const limit = Math.ceil(event.players / 2);
  return standings.filter(row => Number.isInteger(row.placing) && row.placing >= 1 && row.placing <= limit);
}

export function completionEvidence(event, standings) {
  if (event.finished===true || event.status==='finished') return 'source marked finished';
  const positions=new Set(standings.map(row=>row.placing).filter(p=>Number.isInteger(p)&&p>=1&&p<=event.players));
  return positions.size===event.players?'full published standings':null;
}

async function fetchRows(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(20_000), redirect: 'error',
    headers: {'user-agent': 'pokeprotocol-lab M-D tournament intake'}});
  if (!response.ok) throw Error('Limitless HTTP ' + response.status + ' for ' + new URL(url).pathname);
  const result = await response.json();
  assert(Array.isArray(result), 'Unexpected Limitless response');
  return result;
}

export async function collectTournaments(asOf, getRows=fetchRows) {
  const tournaments = new Map();
  let complete = false;
  let previous = Infinity;
  for (let page=1; page<=20; page++) {
    const rows = await getRows(LIMITLESS + '/tournaments?game=VGC&limit=100&page=' + page);
    for (const row of rows) {
      const when = Date.parse(row.date);
      assert(Number.isFinite(when) && when <= previous, 'Cannot establish listing coverage from unordered events');
      previous = when;
      if (mdEvent(row, asOf)) tournaments.set(row.id, row);
    }
    if (rows.length<100 || previous<START) {
      complete = true;
      break;
    }
  }
  assert(complete, 'Listing scan limit reached before M-D boundary');
  const events = [];
  for (const event of tournaments.values()) {
    const standings = await getRows(LIMITLESS + '/tournaments/' + encodeURIComponent(event.id) + '/standings');
    events.push({event, standings});
  }
  return {source: LIMITLESS, asOf, events};
}

export function observedProvenance(snapshot,eventIds,direct=false) {
  if (direct) return snapshot.source===LIMITLESS;
  const source=/^https:\/\/github\.com\/TBDProFabian\/pokeprotocol-lab\/actions\/runs\/[1-9]\d*$/;
  if (snapshot.source!==LIMITLESS && !source.test(snapshot.source)) return false;
  const files=snapshot.archiveEvidence?.files;
  const valid=file=>typeof files?.[file]==='string'&&/^[0-9a-f]{64}$/.test(files[file]);
  return valid('events.json')&&eventIds.length>0&&eventIds.every(id=>
    valid(id+'/details.html')&&valid(id+'/standings.json'));
}
