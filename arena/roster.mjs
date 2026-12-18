import {createHash} from 'node:crypto';
import dex from '../data/md/dex.json' with {type:'json'};

const id = value => typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g,'') : '';
const species = new Map(dex.species.map(s => [s.id,s]));
const items = new Set(dex.items.map(i => i.id));
const moves = new Set(dex.moves.map(m => m.id));

// Only hash the public fields of a complete sheet. Never substitute a base form.
export function fingerprint(sheet) {
 if (!Array.isArray(sheet) || sheet.length !== 6) return;
 const bases = new Set(), held = new Set(), sets = [];
 for (const mon of sheet) {
  const s = species.get(id(mon?.species));
  if (!s || s.isMega || s.battleOnly || s.isBattleOnly || bases.has(s.baseSpecies)) return;
  bases.add(s.baseSpecies);
  const ability = id(mon.ability), item = id(mon.item);
  if (!Object.values(s.abilities).map(id).includes(ability)) return;
  if (mon.item !== '' && (!items.has(item) || held.has(item))) return;
  if (item) held.add(item);
  if (!Array.isArray(mon.moves) || mon.moves.length !== 4) return;
  const list = mon.moves.map(id).sort();
  if (new Set(list).size !== 4 || list.some(m => !moves.has(m) || !s.learnset.includes(m))) return;
  sets.push(JSON.stringify([s.id,ability,item,list]));
 }
 const payload = ['pokeprotocol.ots.v1','gen9championsvgc2026regmdots',sets.sort()];
 return 'ots-v1:'+createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
