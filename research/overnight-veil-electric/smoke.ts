// Controlled native mechanics/telemetry check: force turn-one Veil in a mirror without opponent disruption.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadDex} from '../src/engine/load.ts';
import {importTeam,validateTeam} from '../src/engine/sets.ts';
import {playBattle} from '../src/engine/battle.ts';
import {makePlayer} from '../src/engine/players.ts';
import {jointActions,encodeJoint} from '../src/engine/policy/actions.ts';
import {tracePlayers,audit} from './native-evidence.mjs';
import {parseBattleLog} from './parse-log.mjs';
const p=JSON.parse(fs.readFileSync('../research/overnight-veil-electric/protocol.json','utf8')),dex=loadDex(),out='../reports/overnight-veil-electric';
fs.mkdirSync(out,{recursive:true});
for(const key of ['froslass__heatran','ninetales__heatran','ninetales_fd__heatran']){
 const team=importTeam(p.teams[key].paste);assert(validateTeam(team).ok,key);
 const a=makePlayer({type:'heuristic'},dex,41),b=makePlayer({type:'heuristic'},dex,42);
 const mega=key.startsWith('froslass');
 let requests=[];
 for(const [index,x] of [a,b].entries()){
  x.player.preview=()=> 'team 4635';
  const base=x.player.choose.bind(x.player);let first=true;
  x.player.choose=(view,ctx)=>{
   if(!first)return base(view,ctx);
   first=false;
   const choices=jointActions(view);
   const chosen=choices.find(j=>{
    const left=j[0],right=j[1];
    return left?.kind==='move'&&right?.kind==='move'&&left.id===(index===0?'auroraveil':'protect')&&left.mega===(index===0&&mega)&&right.id==='protect'&&!right.mega;
   });
   assert(chosen,'expected turn-one legal action unavailable');
   requests.push({index,turn:view.turn,weather:view.field.weather,choice:encodeJoint(chosen)});
   return encodeJoint(chosen);
  };
 }
 const trace=tracePlayers([a.player,b.player]);
 const result=playBattle({seed:'veil-native-smoke|'+key,p1:team,p2:team,players:trace.players,assume:[a.assume,b.assume],keepLog:true,maxTurns:180});
 const telemetry=parseBattleLog(result.log,'p1'),proof=audit(result,trace.decisions);
 fs.writeFileSync(out+'/smoke-'+key+'.json',JSON.stringify({key,requests,telemetry,proof,log:result.log},null,2)+'\n');
 console.log('VEIL_SMOKE '+JSON.stringify({key,requests,firstVeil:telemetry.firstVeil,proof}));
 assert(proof.valid,'native evidence failure');
 assert.equal(telemetry.firstVeil,1,'forced turn-one Veil was not recorded');
}
