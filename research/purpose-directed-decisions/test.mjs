import {test} from 'node:test';import assert from 'node:assert/strict';
import {scope,neighborhood,assess,propose} from './purpose.mjs';
const state=()=>({gravity:0,trickRoom:0,ownTailwind:{active:false,remaining:0},oppActive:[0,1].map(i=>({species:'foe'+i,volatiles:[],ability:'',possibleMega:false,speed:{low:100,high:120},movePriorities:[{id:'attack',priority:0}]})),
 risk:[0,1].map(slot=>[0,1].map(foe=>({foe,move:'attack',priority:0,conditional:false,hypotheses:[{koIfAttempted:0}]})))});
const pub={opp:{active:[{species:'foe0',first:false},{species:'foe1',first:false}]}};
const d=(slot,ko=0,min=60)=>({side:'opp',slot,conditionalTargetSurvival:false,hypotheses:[{koIfAttempted:ko,min,hp:100,priorityBlocked:false},{koIfAttempted:ko,min,hp:100,priorityBlocked:false}]});
const act=(slot,move,damage=[],extra={})=>({slot,actor:'mon'+slot,move,nativeTarget:damage[0]?.slot+1||null,role:move==='protect'?'protect':move==='tailwind'?'speed-control':move==='calmmind'?'setup':'attack',priority:move==='protect'?4:0,accuracy:1,conditional:false,own:{volatiles:[],status:'',protectStreak:0},order:[{relation:'before'},{relation:'before'}],speed:{low:150,high:150},damage,...extra});
const j=(actions,extra={})=>({facts:{actions,combo:[]},eval:{score:1,offense:.5,defense:.4,support:.2,...extra}});
const behind={position:'behind',phase:'midgame'};
test('scope includes opening, even/uncertain and behind; rejects forced switch',()=>{
 const side=(alive,hp,unrevealed=0)=>({aliveCount:alive,unrevealed,mons:[{active:true,hpPct:hp},{active:true,hpPct:hp}]});
 const v={turn:1,request:{active:[{},{}]},me:side(2,40),opp:side(3,100,1)};
 assert.equal(scope(v).position,'behind');assert.equal(scope(v).phase,'opening');
 v.turn=7;assert.equal(scope(v).phase,'midgame');
 v.request.forceSwitch=[true,false];assert.equal(scope(v),null);
});
test('credible knockout is targeted and conditional shield or opposing earlier threat disqualifies it',()=>{
 const p=act(1,'moonblast',[d(1,0,20)]),b=j([act(0,'shadowball',[d(0,0,20)]),p]),a=j([act(0,'moonblast',[d(0,1,105)]),p]);
 assert.equal(assess(b,a,state(),pub,behind).purpose,'credible-first-ko');
 const s=state();s.risk[0][0].priority=1;s.risk[0][0].hypotheses=[{koIfAttempted:1}];assert.equal(assess(b,a,s,pub,behind),null);
 const shield=structuredClone(a);shield.facts.actions[0].damage[0].conditionalTargetSurvival=true;assert.equal(assess(b,shield,state(),pub,behind),null);
});
test('redundant attack is redirected only if the partner retains the sampled KO',()=>{
 const p=act(1,'moonblast',[d(0,1,105)]),b=j([act(0,'shadowball',[d(0,0,50)]),p]),a=j([act(0,'shadowball',[d(1,0,60)]),p]);
 assert.equal(assess(b,a,state(),pub,behind).purpose,'avoid-overlap');
 const q=act(1,'moonblast',[d(0,0,70)]);assert.equal(assess(j([b.facts.actions[0],q]),j([a.facts.actions[0],q]),state(),pub,behind),null);
});
test('Protect requires credible before-action threat and unchanged partner progress',()=>{
 const s=state();s.risk[0][0].priority=1;s.risk[0][0].hypotheses=[{koIfAttempted:1}];
 const p=act(1,'moonblast',[d(1,0,60)]),x=act(0,'shadowball',[d(0,0,20)]),b=j([x,p]),a=j([act(0,'protect'),p],{defense:.1});
 assert.equal(assess(b,a,s,pub,behind).purpose,'protect-with-progress');
 x.own.protectStreak=1;assert.equal(assess(b,a,s,pub,behind),null);
});
test('Tailwind requires real modeled speed swing and no existing Tailwind',()=>{
 const s=state(),p=act(1,'moonblast',[d(0,0,70)],{speed:{low:80,high:80},order:[{relation:'after'},{relation:'after'}]}),x=act(0,'shadowball',[d(1,0,10)]);
 const a=j([act(0,'tailwind'),p],{support:.4});
 assert.equal(assess(j([x,p]),a,s,pub,behind).purpose,'restore-speed');
 s.ownTailwind.active=true;assert.equal(assess(j([x,p]),a,s,pub,behind),null);
});
test('ranked candidate guard preserves one slot and the score neighborhood, excludes Mega and switch',()=>{
 const action=(slot,id,target=1,mega=false)=>({slot,kind:'move',id,target,mega}),base=[action(0,'shadowball'),action(1,'moonblast')],eval0={score:1,offense:0,defense:0,support:0},r=(joint,score)=>({joint,eval:{...eval0,score}}),enc=x=>JSON.stringify(x);
 const good=[action(0,'shadowball',2),base[1]],other=[action(0,'shadowball',2),action(1,'moonblast',2)];
 const n=neighborhood([r(base,1),r(good,.95),r(other,1),r([action(0,'moonblast'),base[1]],.8),r([action(0,'shadowball',2,true),base[1]],1),r([{kind:'switch',slot:0,to:3},base[1]],1)],enc(base),enc);
 assert.equal(n.alternatives.length,1);assert.deepEqual(n.alternatives[0].joint,good);
});
