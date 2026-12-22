// Generic fail-closed evidence gate for offline policy studies. A win is not enough.
import assert from 'node:assert/strict';
export const slotKey=xs=>[...xs].sort((a,b)=>a-b).join(',');
export function verifyCells(expected, rows) {
  const byId=new Map(expected.map(x=>[x.id,x]));
  assert.equal(byId.size,expected.length,'duplicate planned cell');
  assert.equal(rows.length,expected.length,'missing or extra completed cells');
  const seen=new Set();
  for (const row of rows) {
    const job=byId.get(row.id);
    assert(job&&!seen.has(row.id),'unexpected or duplicate result: '+row.id);
    seen.add(row.id);
    assert(row.audit?.valid===true,'native evidence invalid: '+row.id);
    assert(typeof row.win==='boolean'&&typeof row.commander==='boolean','missing outcome or activation telemetry: '+row.id);
    for(const k of ['phase','team','foe','side','profile','seed'])assert.equal(row[k],job[k],k+' mismatch');
    assert(Array.isArray(row.brought)&&row.brought.length===4&&new Set(row.brought).size===4&&row.brought.every(i=>Number.isInteger(i)&&i>=0&&i<6),'invalid brought four');
    assert(Array.isArray(row.leads)&&row.leads.length===2&&new Set(row.leads).size===2&&row.leads.every(i=>row.brought.includes(i)),'invalid leads');
    assert.equal(slotKey(row.brought),slotKey(row.submitted),'native bring mismatch');
    assert.equal(slotKey(row.leads),slotKey(row.submitted.slice(0,2)),'native lead mismatch');
    if(job.force)assert.equal(slotKey(row.brought),slotKey(job.force),'counterfactual bring mismatch');
    if(job.noCommander)assert.equal(row.commander,false,'Commander activation in no-Commander test');
  }
  return {planned:expected.length,verified:rows.length,passed:true};
}
export function allBrings() {
  const out=[];
  for(let a=0;a<6;a++)for(let b=a+1;b<6;b++)for(let c=b+1;c<6;c++)for(let d=c+1;d<6;d++)out.push([a,b,c,d]);
  return out;
}
