// Exact versioned diagnostic retrieval. This is not a trained policy; do not
// mount exposed benchmark memory into the holdout decision engine.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const [file,teamHash,fieldDigest,foe,policySha]=process.argv.slice(2);
assert(file&&/^[a-f0-9]{64}$/.test(teamHash??'')&&/^[a-f0-9]{64}$/.test(fieldDigest??'')&&/^\d+$/.test(foe??'')&&/^[a-f0-9]{64}$/.test(policySha??''));
const data=JSON.parse(fs.readFileSync(file,'utf8'));
assert(data.schema==='pokeprotocol.offline-preview-memory.v1'||data.schema==='pokeprotocol.offline-preview-memory.v2');
const compatible=(data.teamHash??data.candidateHash)===teamHash&&data.fieldDigest===fieldDigest&&(data.policySha256??data.source?.candidatePreviewSha256)===policySha&&data.format==='gen9championsvgc2026regmd';
const rows=compatible?(data.rows??data.comparisons).filter(r=>r.foe===Number(foe)):[];
const counts={};
for(const r of rows){
 const own=(r.own??r.newOwn).slice(0,2).sort().join('+'),opp=r.opp.slice(0,2).sort().join('+'),k=own+' vs '+opp;
 const c=counts[k]??={games:0,wins:0,turn1Behind:0,turn2Behind:0};
 c.games++;c.wins+=Number(r.win??r.newWin);const ko=r.t1t2KoMargin??r.newKo;c.turn1Behind+=Number(ko[0]<0);c.turn2Behind+=Number(ko[1]<0);
}
console.log(JSON.stringify({scope:'exact-version diagnostic counts; no extrapolation; no policy changes',compatible,samples:rows.length,counts},null,2));
