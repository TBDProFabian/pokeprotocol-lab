import test from 'node:test';
import assert from 'node:assert/strict';
import {roundRobin,rate} from '../research/md/population-010/pairs.mjs';

test('215-build schedule covers exactly 23005 unique unordered pairs',()=>{
 const rows=roundRobin(215);
 assert.equal(rows.length,23005);
 assert.equal(new Set(rows.map(r=>r.a+':'+r.b)).size,rows.length);
 for(let i=0;i<215;i++){
  const round=rows.filter(r=>r.round===i);
  assert.equal(new Set(round.flatMap(r=>[r.a,r.b])).size,214);
 }
});
test('rating rewards beating strong opponents, preserves symmetry and tracks coverage',()=>{
 const r=rate(4,[{a:0,b:1,points:1},{a:1,b:2,points:1},{a:0,b:2,points:1}]);
 assert(r[0].rating>r[1].rating&&r[1].rating>r[2].rating);
 assert.equal(r[3].rating,1500);
 assert.equal(r[3].opponents,0);
 assert.deepEqual(rate(2,[{a:0,b:1,points:.5}]),[{rating:1500,opponents:1},{rating:1500,opponents:1}]);
});
