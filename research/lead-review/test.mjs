import {dependencies,prospectiveSnow} from './dependencies.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const mon={species:'Froslass',item:'Froslassite',canMega:true,moves:['Aurora Veil']};
const dex={megaForStone:id=>id==='froslassite'?{baseId:'froslass',name:'M'}:null,getSpecies:name=>name==='M'?{abilities:{0:'Snow Warning'}}:{id:'froslass'}};
const a={kind:'move',id:'auroraveil',mega:true};
test('only consider same-turn snow if Mega ability supports it',()=>{
 assert(prospectiveSnow(a,mon,dex));
 assert(!prospectiveSnow({...a,mega:false},mon,dex));
 assert(!prospectiveSnow(a,{...mon,item:'Focus Sash'},dex));
 assert(!prospectiveSnow(a,{...mon,canMega:false},dex));
 assert.equal(dependencies([mon],()=> 'Snow Warning').length,0);
 assert.equal(dependencies([mon]).length,1);
});
test('external terrain and charge turn are different findings',()=>{
 const t=[{item:'Grassy Seed',moves:[]},{item:'Assault Vest',moves:['Electro Shot']}];
 assert.deepEqual(dependencies(t).map(x=>x.severity),['external-only','charge-turn']);
 assert.deepEqual(dependencies([...t,{ability:'Grassy Surge',moves:['Rain Dance']}]),[]);
 assert.deepEqual(dependencies([{...t[1],item:'Power Herb'}]),[]);
});
