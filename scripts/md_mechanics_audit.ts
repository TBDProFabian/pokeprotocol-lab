// Deterministic isolated probes. Cases without a behavioral test are explicitly pending.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PS,CALC} from '../src/engine/vendor.ts';
import {FORMAT_ID,PROBE_FORMAT_ID} from '../src/engine/pins.ts';
import {loadDex} from '../src/engine/load.ts';
import {importTeam} from '../src/engine/sets.ts';
import {playBattle} from '../src/engine/battle.ts';
import {HeuristicPlayer} from '../src/engine/policy/heuristic.ts';
import {RandomPlayer} from '../src/engine/policy/random.ts';
const mode=process.argv[2],out='../reports/md/';
const sd=PS.Dex.forFormat(FORMAT_ID),dex=loadDex();
const delta=JSON.parse(fs.readFileSync('../data/md/release-delta.json','utf8'));
const field=JSON.parse(fs.readFileSync('../data/md/synthetic-seeds.json','utf8'));
const seeds=['a','b','c'].map(id=>importTeam(fs.readFileSync('../teams/md-genesis-'+id+'.txt','utf8')));
const cases=[];
function probe(id,fn,kind='behavior'){
  try{fn();cases.push({id,kind,status:'passed'});}
  catch(e){cases.push({id,kind,status:'failed',error:String(e)});console.error(id+': '+String(e?.stack||e));}
}
function save(name,value){fs.writeFileSync(out+name+'.json',JSON.stringify(value,null,2)+'\n');}
function set(species,ability,item='',moves=['Protect']){
  return {species,ability,item,moves,nature:'Serious',level:50,evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}};
}
const filler=()=>set('Snorlax','Immunity');
function battle(a,d,ally=filler(),foe=filler()){
  const b=new PS.Battle({formatid:PROBE_FORMAT_ID,seed:[1,2,3,4]});
  b.setPlayer('p1',{name:'p1',team:[a,ally]});
  b.setPlayer('p2',{name:'p2',team:[d,foe]});
  if(b.p1.activeRequest?.teamPreview){b.choose('p1','team 12');b.choose('p2','team 12');}
  return {b,a:b.p1.active[0],d:b.p2.active[0],ally:b.p1.active[1],foe:b.p2.active[1]};
}
function damage(x,m){
  const move=x.b.dex.getActiveMove(m);move.willCrit=false;
  x.b.random=(n)=>n===16?15:0;
  x.b.activeMove=move;x.b.activePokemon=x.a;x.b.activeTarget=x.d;
  return x.b.actions.getDamage(x.a,x.d,move,true);
}
function greater(id,withSet,withoutSet,target,move){
  probe(id,()=>assert(damage(battle(withSet,target),move)>damage(battle(withoutSet,target),move)));
}
if(mode==='regression'){
  probe('legacy:level-50-stats',()=>{const x=battle(set('Snorlax','Immunity'),filler());assert.equal(x.a.level,50);assert.equal(x.a.maxhp,235);});
  probe('legacy:levitate',()=>{const x=battle(set('Garchomp','Rough Skin'),set('Latias','Levitate'));assert.equal(x.d.runImmunity('Ground'),false);});
  probe('legacy:fairy-dragon-immunity',()=>{const x=battle(set('Salamence','Intimidate'),set('Primarina','Torrent'));assert.equal(x.d.runImmunity('Dragon'),false);});
  probe('legacy:intimidate',()=>{const x=battle(set('Incineroar','Intimidate'),filler());assert.equal(x.d.boosts.atk,-1);});
  probe('legacy:grassy-surge',()=>{const x=battle(set('Rillaboom','Grassy Surge'),filler());assert.equal(x.b.field.terrain,'grassyterrain');});
  probe('legacy:competitive',()=>{const x=battle(set('Incineroar','Intimidate'),set('Milotic','Competitive'));assert.equal(x.d.boosts.spa,2);});
  const passed=cases.every(x=>x.status==='passed');save(mode,{passed,cases});if(!passed)process.exitCode=1;
}else if(mode==='changes'){
  greater('item:Choice Band',set('Basculegion','Adaptability','Choice Band'),set('Basculegion','Adaptability'),filler(),'Wave Crash');
  greater('item:Choice Specs',set('Latios','Levitate','Choice Specs'),set('Latios','Levitate'),filler(),'Dragon Pulse');
  probe('item:Assault Vest',()=>{const a=set('Latios','Levitate');assert(damage(battle(a,set('Archaludon','Stamina','Assault Vest')),'Dragon Pulse')<damage(battle(a,set('Archaludon','Stamina')),'Dragon Pulse'));});
  probe('item:Adrenaline Orb',()=>{const x=battle(set('Incineroar','Intimidate'),set('Milotic','Competitive','Adrenaline Orb'));assert.equal(x.d.boosts.spe,1);assert.equal(x.d.item,'');});
  for(const [name,status] of [['Flame Orb','brn'],['Toxic Orb','tox']])probe('item:'+name,()=>{const x=battle(set('Zangoose','Toxic Boost',name),filler());x.b.choose('p1','move 1, move 1');x.b.choose('p2','move 1, move 1');assert.equal(x.a.status,status);});
  for(const [name,base,ability,mega] of [['Heatranite','Heatran','Flash Fire','Heatran-Mega'],['Latiasite','Latias','Levitate','Latias-Mega'],['Latiosite','Latios','Levitate','Latios-Mega'],['Tatsugirinite','Tatsugiri','Storm Drain','Tatsugiri-Curly-Mega']])probe('item:'+name,()=>{const x=battle(set(base,ability,name),filler());assert(x.b.actions.runMegaEvo(x.a));assert.equal(x.a.species.name,mega);});
  probe('ability:Commander',()=>{const x=battle(set('Dondozo','Unaware'),filler(),set('Tatsugiri','Commander'));assert(x.a.volatiles.commanded);for(const k of ['atk','def','spa','spd','spe'])assert.equal(x.a.boosts[k],2);});
  probe('ability:Special Order',()=>{const x=battle(set('Tatsugiri','Storm Drain','Tatsugirinite'),filler());x.b.actions.runMegaEvo(x.a);assert.equal(x.a.ability,'specialorder');assert.equal(x.a.boosts.spa,1);});
  greater("ability:Dragon's Maw",set('Regidrago',"Dragon's Maw"),set('Regidrago','Pressure'),filler(),'Dragon Pulse');
  greater('ability:Transistor',set('Regieleki','Transistor'),set('Regieleki','Pressure'),filler(),'Thunderbolt');
  probe('ability:Toxic Boost',()=>{const x=battle(set('Zangoose','Toxic Boost'),filler());const before=damage(x,'Facade');x.a.setStatus('tox');assert(damage(x,'Facade')>before*3);});
  probe('move:Dragon Energy',()=>{const x=battle(set('Regidrago',"Dragon's Maw"),filler());const full=damage(x,'Dragon Energy');x.a.hp=Math.floor(x.a.maxhp/2);assert(damage(x,'Dragon Energy')<full);});
  probe('move:Crush Grip',()=>{const x=battle(set('Regigigas','Slow Start'),filler());const full=damage(x,'Crush Grip');x.d.hp=Math.floor(x.d.maxhp/2);assert(damage(x,'Crush Grip')<full);});
  // Use Showdown's real move pipeline in controlled positions; force hits and
  // secondary effects, but keep critical hits disabled for reproducible fixtures.
  function use(x,name,attacker=x.a,target=x.d){
    const m=x.b.dex.getActiveMove(name);m.willCrit=false;
    x.b.forceRandomChance=true;
    return x.b.actions.useMove(m,attacker,{target});
  }
  probe('item:Weakness Policy',()=>{
    const x=battle(set('Snorlax','Immunity'),set('Latias','Levitate','Weakness Policy'));
    use(x,'Ice Punch');assert.equal(x.d.item,'');assert.equal(x.d.boosts.atk,2);assert.equal(x.d.boosts.spa,2);
  });
  probe('item:Mirror Herb',()=>{
    const x=battle(set('Snorlax','Immunity','Mirror Herb'),set('Latias','Levitate','',['Calm Mind']));
    x.b.choose('p1','move 1, move 1');x.b.choose('p2','move 1, move 1');assert.equal(x.a.item,'');assert.equal(x.a.boosts.spa,1);assert.equal(x.a.boosts.spd,1);
  });
  probe('ability:Battle Bond',()=>{
    const x=battle(set('Greninja-Bond','Battle Bond','',['Water Gun']),set('Snorlax','Immunity','',['Tackle']));
    x.d.hp=1;x.b.forceRandomChance=true;
    x.b.choose('p1','move 1 1, move 1');x.b.choose('p2','move 1 1, move 1');
    assert(x.d.fainted,'expected first KO');assert.equal(x.a.boosts.atk,1);assert.equal(x.a.boosts.spa,1);assert.equal(x.a.boosts.spe,1);assert.equal(x.a.bondTriggered,true);
    // A second real faint event must not trigger again.
    x.b.runEvent('SourceAfterFaint',x.d,x.a,x.b.dex.moves.get('Water Gun'),1);assert.equal(x.a.boosts.spa,1);
  });
  probe('ability:Color Change',()=>{
    const x=battle(set('Snorlax','Immunity'),set('Kecleon','Color Change'));
    use(x,'Water Gun');assert(x.d.hasType('Water'));
  });
  probe('ability:Costar',()=>{
    const x=battle(set('Flamigo','Costar'),filler());
    x.ally.boosts.atk=2;x.ally.boosts.def=1;
    x.b.singleEvent('Start',x.a.getAbility(),x.a.abilityState,x.a);
    assert.equal(x.a.boosts.atk,2);assert.equal(x.a.boosts.def,1);
  });
  probe('ability:Download',()=>{
    const x=battle(set('Porygon-Z','Download'),set('Regirock','Clear Body'),filler(),set('Regirock','Clear Body'));
    assert.equal(x.a.boosts.spa,1);
  });
  probe('ability:Slow Start',()=>{
    const x=battle(set('Regigigas','Slow Start'),filler());
    const slow=x.a.getStat('spe');assert.equal(slow,Math.floor(x.a.storedStats.spe/2));
    x.a.activeTurns=1;
    for(let i=0;i<5;i++)x.b.singleEvent('Residual',x.a.getAbility(),x.a.abilityState,x.a);
    assert.equal(x.a.getStat('spe'),x.a.storedStats.spe);
  });
  probe('ability:Storm Drain',()=>{
    const x=battle(set('Snorlax','Immunity'),set('Tatsugiri','Storm Drain'));
    const hp=x.d.hp;use(x,'Water Gun');assert.equal(x.d.hp,hp);assert.equal(x.d.boosts.spa,1);
  });
  probe('ability:Water Compaction',()=>{
    const x=battle(set('Snorlax','Immunity'),set('Heatran','Flash Fire','Heatranite'));
    assert(x.b.actions.runMegaEvo(x.d));use(x,'Water Gun');assert.equal(x.d.boosts.def,2);
  });
  probe('ability:Water Veil',()=>{
    const x=battle(set('Dondozo','Water Veil'),filler());x.a.setStatus('brn');assert.equal(x.a.status,'');
  });
  probe('ability:Flash Fire',()=>{
    const x=battle(set('Snorlax','Immunity'),set('Heatran','Flash Fire','Heatranite'));
    const hp=x.d.hp;use(x,'Ember');assert.equal(x.d.hp,hp);assert(x.d.volatiles.flashfire);
    assert(x.b.actions.runMegaEvo(x.d));assert(x.d.volatiles.flashfire);assert.equal(x.d.ability,'watercompaction');
  });
  probe('ability:Stalwart',()=>{
    const x=battle(set('Archaludon','Stalwart'),filler());
    x.d.addVolatile('substitute');const hp=x.d.hp;use(x,'Dragon Pulse');assert(x.d.hp<hp);assert(x.d.volatiles.substitute);
    const m=x.b.dex.getActiveMove('Dragon Pulse');assert.equal(x.b.getTarget(x.a,m,x.a.getLocOf(x.foe),x.d),x.d);
  });
  probe('move:Conversion',()=>{
    const x=battle(set('Porygon-Z','Adaptability','',['Thunderbolt','Conversion']),filler());
    use(x,'Conversion',x.a,x.a);assert(x.a.hasType('Electric'));
  });
  probe('move:Conversion 2',()=>{
    const x=battle(set('Porygon-Z','Adaptability'),filler());
    x.d.lastMoveUsed=x.b.dex.getActiveMove('Flamethrower');
    use(x,'Conversion 2');assert(x.b.dex.getEffectiveness('Fire',x.a)<0 || !x.a.runImmunity('Fire'));
  });
  probe('move:Doodle',()=>{
    const x=battle(set('Grafaiai','Prankster'),set('Latias','Levitate'));
    use(x,'Doodle');assert.equal(x.a.ability,'levitate');assert.equal(x.ally.ability,'levitate');
  });
  for(const [name,species,stat] of [['Mist Ball','Latias','spa'],['Luster Purge','Latios','spd']])probe('move:'+name,()=>{
    const x=battle(set(species,'Levitate'),filler());use(x,name);assert.equal(x.d.boosts[stat],-1);assert.equal(sd.moves.get(name).secondary.chance,50);
  });
  for(const [name,species,ability] of [['Magma Storm','Heatran','Flash Fire'],['Thunder Cage','Regieleki','Transistor']])probe('move:'+name,()=>{
    const x=battle(set(species,ability),filler());const hp=x.d.hp;use(x,name);assert(x.d.hp<hp);assert(x.d.volatiles.partiallytrapped);
  });
  probe('move:Order Up',()=>{
    for(const [species,stat] of [['Tatsugiri','atk'],['Tatsugiri-Droopy','def'],['Tatsugiri-Stretchy','spe']]){
      const x=battle(set('Dondozo','Unaware'),filler(),set(species,'Commander'));
      assert.equal(x.a.boosts[stat],2);use(x,'Order Up');assert.equal(x.a.boosts[stat],3);
    }
  });
  for(const c of delta.moveChanges)probe('move:'+c.name,()=>{
    const m=sd.moves.get(c.name);assert.equal(m.accuracy,c.accuracy.new);
    const x=battle(set('Snorlax','Immunity'),filler());
    const calls=[];x.b.randomChance=(n,d)=>{calls.push([n,d]);return true;};
    const move=x.b.dex.getActiveMove(c.name);const results=x.b.actions.hitStepAccuracy([x.d],x.a,move);
    assert.equal(results[0],true);assert(calls.some(([n,d])=>n===c.accuracy.new&&d===100));
    if(c.flinchChance){
      assert.equal(m.secondary.chance,c.flinchChance.new);
      // Showdown secondaries use random(100), not randomChance(20,100).
      // Test both sides of the exact cutoff through complete battle turns.
      for(const roll of [19,20]){
        const y=battle(set('Aerodactyl','Pressure','',['Rock Slide']),set('Snorlax','Immunity','',['Tackle']),filler(),set('Snorlax','Immunity','',['Tackle']));
        const rolls=[];const random=y.b.random.bind(y.b);
        y.b.randomChance=(n,d)=>n===95&&d===100;
        y.b.random=(...args)=>{if(args.length===1&&args[0]===100){rolls.push(roll);return roll;}return random(...args);};
        y.b.choose('p1','move 1, move 1');y.b.choose('p2','move 1 1, move 1 1');
        assert(rolls.length>=2,'secondary rolls not exercised for both targets');
        assert.equal(y.b.log.filter(l=>l.includes('|cant|')&&l.includes('|flinch')).length,roll===19?2:0,'incorrect flinch boundary at '+roll);
      }
    }
  });

  const expected=[...new Set([...delta.items.map(x=>'item:'+x.name),...delta.newMoves.map(n=>'move:'+n),...delta.moveChanges.map(x=>'move:'+x.name),...delta.newAbilities.map(n=>'ability:'+n),...delta.abilityChanges.map(x=>'ability:'+x.name)])];
  for(const id of expected)if(!cases.some(x=>x.id===id))cases.push({id,kind:'behavior',status:'pending',reason:'explicit deterministic probe not implemented'});
  save(mode,{cases,coverage:cases.filter(x=>x.status==='passed'&&x.kind==='behavior').length,required:expected.length});
  // The gate receipt independently rejects pending/failed probes; never pretend a metadata check is behavior.
}else if(mode==='policy'){
  let invalidChoices=0,turncaps=0,games=0;
  const commander=field.teams.find(x=>x.id==='commander').sets;
  assert.equal(commander[0].species,'Dondozo');
  assert.equal(commander[1].ability,'Commander');
  let commanderActivations=0,forcedActivations=0;
  const battleDetails=[];
  for(let i=0;i<18;i++){
    const forced=i>=12;
    const swap=i%2===1,a=seeds[i%3],b=commander;
    const players=[new HeuristicPlayer(dex,{seed:i}),new HeuristicPlayer(dex,{seed:i+12})];
    if(forced)players[swap?0:1].preview=()=> 'team 1234';
    const x=playBattle({p1:swap?b:a,p2:swap?a:b,players,seed:'md-policy-'+i,keepLog:true});
    games++;invalidChoices+=x.p1.stats.invalid+x.p2.stats.invalid;turncaps+=Number(x.endedBy==='turncap');
    const commanderSide=swap?'p1':'p2';
    const activation=Boolean(x.log?.some(l=>l.includes('-activate')&&l.includes('Commander')&&l.includes('|'+commanderSide)));
    if(forced)forcedActivations+=Number(activation);
    else commanderActivations+=Number(activation);
    battleDetails.push({seed:x.seed,forced,commanderSide,activation,endedBy:x.endedBy,turns:x.turns,p1:x.p1,p2:x.p2,evidence:x.evidence,
      log:((forced&&!activation)||x.endedBy==='turncap'||x.p1.stats.invalid+x.p2.stats.invalid>0)?x.log:undefined});
  }
  const passed=invalidChoices===0&&turncaps===0&&forcedActivations===6;
  save(mode,{passed,games,invalidChoices,turncaps,commanderActivations,forcedActivations,battleDetails});
  console.log(JSON.stringify({passed,games,invalidChoices,turncaps,commanderActivations,forcedActivations,battles:battleDetails.map(({log,evidence,...x})=>x)}));
  if(!passed)process.exitCode=1;
}else throw Error('unknown probe mode');
