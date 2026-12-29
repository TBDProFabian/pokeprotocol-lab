import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
const src=stripTypeScriptTypes(fs.readFileSync(new URL('./turn-one.ts',import.meta.url),'utf8'));
const {evaluateTurn2,blocked2,fake2,chooseJointPreview2}=new Function('toID','calculate','duel','sample',src+'\nreturn {evaluateTurn2,blocked2,fake2,chooseJointPreview2};')(
    s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,''),()=>({rolls:Array(16).fill(65),defenderMaxHP:100}),()=>0,()=>0);
const mon=(spe,types=['Normal'],item='',ability='')=>({stats:{spe},types,set:{item},ability,species:'fixture'+spe,key:String(spe)+types+item+ability,moves:[],tags:new Set()});
const attack=(slot,target,damage=1,priority=0,id='attack',kind='attack')=>({slot,id,kind,priority,targets:[target],damage:Array.from({length:4},(_,i)=>Array(3).fill(i===target?damage:0)),rating:damage,multi:false});
const special=(slot,kind,priority=0)=>({slot,id:kind,kind,priority,targets:[],damage:Array.from({length:4},()=>[0,0,0]),rating:0,multi:false});
const blank=()=>[special(0,'idle'),special(1,'idle'),special(2,'idle'),special(3,'idle')];
test('faster lethal attack denies slower action instead of trading damage',()=>{
    const u=[mon(100),mon(20),mon(200),mon(30)],a=blank();a[0]=attack(0,2);a[2]=attack(2,0);
    assert.equal(evaluateTurn2(u,a,{},0),-.5);
});
test('Protect protects the selected slot and consumes the action',()=>{
    const u=[mon(100),mon(20),mon(200),mon(30)],a=blank();a[0]=special(0,'protect',4);a[2]=attack(2,0);
    assert.equal(evaluateTurn2(u,a,{},0),0);
});
test('Fake Out occupies one action and denies the slower enemy',()=>{
    const u=[mon(100),mon(20),mon(200),mon(30)],a=blank();a[0]=attack(0,2,.1,3,'fakeout','fakeout');a[2]=attack(2,0);
    assert.ok(evaluateTurn2(u,a,{},0)>0&&evaluateTurn2(u,a,{},0)<.1);
});
test('conditional priority fails if target Protects or uses setup',()=>{
    const u=[mon(100),mon(20),mon(200),mon(30)],a=blank();a[0]=attack(0,2,1,1,'suckerpunch');a[2]=special(2,'setup');
    assert.equal(evaluateTurn2(u,a,{},0),-.1);
    a[2]=attack(2,0);assert.equal(evaluateTurn2(u,a,{},0),.5);
});
test('combined hits break Focus Sash',()=>{
    const u=[mon(100),mon(80),mon(20,['Normal'],'Focus Sash'),mon(30)],a=blank();a[0]=attack(0,2);assert.ok(evaluateTurn2(u,a,{},0)<.5);
    a[1]=attack(1,2,.2);assert.equal(evaluateTurn2(u,a,{},0),.5);
});
test('priority protection and Ghost Fake Out immunity',()=>{
    const g=mon(90,['Ghost']),n=mon(70),arm=mon(40,['Normal'],'','armortail');
    assert.equal(fake2(g,[g,n],{}),false);assert.equal(blocked2(n,[n,arm],{},1),true);
    assert.equal(blocked2(n,[n,g],{terrain:'psychicterrain'},1),true);
    assert.equal(blocked2(mon(90,['Flying']),[n,g],{terrain:'psychicterrain'},1),false);
});
test('downstream speed order changes after Tailwind',()=>{
    const u=[mon(190),mon(100),mon(150),mon(20)],a=blank();a[0]=special(0,'tailwind');a[1]=attack(1,2);a[2]=attack(2,1);
    assert.ok(evaluateTurn2(u,a,{},0)>.45);
});
test('all routes inspected, no arbitrary Mega preference',()=>{
    const u=[mon(100),mon(80),mon(60),mon(40),mon(30),mon(20)],b=[mon(110),mon(90),mon(65),mon(45)];
    const my=[{bring:[0,1,2,3],mega:null,bringIndex:0,units:u.slice(0,4)},{bring:[0,1,4,5],mega:5,bringIndex:1,units:[u[0],u[1],u[4],u[5]]}];
    const their=[{bring:[0,1,2,3],mega:null,bringIndex:0,units:b}];
    const r=chooseJointPreview2({},u,their,my,{row:[1,0],col:[1]},[[0],[0]],0);
    assert.equal(r.diagnostics.routes.length,2);assert.equal(r.chosenRoute.mega,null);
});
