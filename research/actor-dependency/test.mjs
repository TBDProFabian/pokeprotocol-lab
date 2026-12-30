import test from 'node:test';
import assert from 'node:assert/strict';
import {availability} from './availability.mjs';
const mon=(slot,species,flags=[],more={})=>({slot,species,volatiles:flags,active:slot<2,position:slot<2?slot:-1,fainted:false,hp:100,ability:'',...more});
test('ordinary roster keeps live reserves in coverage pool',()=>{
 const a=availability([mon(0,'A'),mon(1,'B'),mon(2,'C'),mon(3,'D',[],{fainted:true,hp:0})]);
 assert.equal(a.alive,3);assert.equal(a.available.length,3);assert.deepEqual(a.latent,[]);
});
test('commander is a living latent resource, not an independent responder or target',()=>{
 const a=availability([mon(0,'host',['commanded']),mon(1,'passenger',['commanding']),mon(2,'reserve')]);
 assert.equal(a.alive,3);assert.deepEqual(a.available.map(x=>x.species),['host','reserve']);
 assert.deepEqual(a.latent,[{slot:1,species:'passenger',hostSlot:0,hostSpecies:'host',reason:'commander',release:'native volatile cleared'}]);
});
test('release is recognized only after the native volatile clears',()=>{
 const a=availability([mon(0,'host',[],{fainted:true,hp:0}),mon(1,'passenger'),mon(2,'reserve')]);
 assert.equal(a.alive,2);assert.deepEqual(a.available.map(x=>x.species),['passenger','reserve']);assert.deepEqual(a.latent,[]);
});
test('unmatched, malformed, and unsupported states fail closed',()=>{
 assert.throws(()=>availability([mon(0,'host',['commanded']),mon(1,'passenger')]));
 assert.throws(()=>availability([mon(0,'host',['commanded']),mon(2,'passenger',['commanding'])]));
 assert.throws(()=>availability([mon(0,'A',[],{transformed:true})]));
 assert.throws(()=>availability([mon(0,'A',[],{illusion:true})]));
 assert.throws(()=>availability([mon(0,'A'),mon(0,'B')]));
});
