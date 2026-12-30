import test from 'node:test';import assert from 'node:assert/strict';
import {effectAvailable,option,bestOption} from './option.mjs';
test('no generic value for an already active or unavailable condition',()=>{
 assert(effectAvailable('tailwind',{},''));
 assert(!effectAvailable('tailwind',{tailwind:2},''));
 assert(effectAvailable('auroraveil',{},'snowscape'));
 assert(!effectAvailable('auroraveil',{},'sunnyday'));
 assert(!effectAvailable('auroraveil',{auroraveil:2},'snow'));
 assert(!effectAvailable('protect',{},'snow'));
});
test('unhelpful or unsafe setup is not awarded automatic credit',()=>{
 assert.equal(option(-.6,[0],'').value,0);
 assert.equal(option(0,[0],'').value,0);
 assert.equal(option(.8,[1],'').value,0);
 assert.equal(option(.5,[.2,.3],'').value,.25);
 assert.equal(option(.5,[.2,.3],'slp').value,.125);
});
test('multiple possible support options are not credited simultaneously',()=>{
 const b=bestOption([{move:'tailwind',species:'Salamence',value:.1},{move:'auroraveil',species:'Froslass',value:.5}]);
 assert.equal(b.move,'auroraveil');assert.equal(bestOption([]),null);
});
