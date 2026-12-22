// Offline only. No Session, Room, network, battle, player.choose or submission API.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {loadDex} from '../../champions-lab/src/engine/load.ts';
import {importTeam,packTeam,validateTeam} from '../../champions-lab/src/engine/sets.ts';
import {PS} from '../../champions-lab/src/engine/vendor.ts';
import {makePlayer} from '../../champions-lab/src/engine/players.ts';
import {adapt} from '../adaptive/preview.mjs';
import {fingerprint} from '../../arena/roster.mjs';

export function fixture(trainer,profile='current') {
 const filename=profile==='current'?new Map([['Reina','commander-20261217'],['Kaede','chimera-control']]).get(trainer):
   trainer==='Reina'&&profile==='antimeta'?'commander-20261221-antimeta':undefined;
 if(!filename)throw Error('unsupported trainer/profile');
 const paste=readFileSync(new URL('../../arena/'+filename+'.txt',import.meta.url),'utf8');
 // Same packing as supervised-trial.ts, including Reina's shiny flags.
 const raw=PS.Teams.import(paste);
 const myTeam=importTeam(paste).map((s,i)=>raw[i].shiny?{...s,shiny:true}:s);
 if(!validateTeam(myTeam).ok)throw Error('invalid fixture');
 const teamHash=createHash('sha256').update(packTeam(myTeam)).digest('hex');
 return {myTeam,teamHash};
}

export function shadow({trainer,seed,side,paste,history,profile='current'}) {
 const {myTeam,teamHash}=fixture(trainer,profile);
 let oppTeam;
 try {
  oppTeam=importTeam(paste).map(({species,item,ability,moves,nature})=>({
   species,item,ability,moves,name:'',nature,level:50,gender:'',
   evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}
  }));
 } catch { oppTeam=[]; }
 // A missing native preview cannot be reconstructed from a digest or observed leads.
 if(!fingerprint(oppTeam))return {trainer,reason:'incomplete-ots',baseline:null,proposal:null};
 const info={myTeam,oppTeam,side};
 const baseline=makePlayer({type:'heuristic'},loadDex(),seed).player.preview(info);
 const diagnostics={};
 const proposal=adapt(baseline,info,trainer,teamHash,history,diagnostics);
 const four=s=>s.slice(5).split('').sort().join('');
 if(!/^team [1-6]{4}$/.test(baseline)||new Set(four(baseline)).size!==4||four(baseline)!==four(proposal))
  throw Error('invalid selection');
 return {trainer,baseline,proposal,...diagnostics};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try {
  const report=shadow(JSON.parse(readFileSync(0,'utf8')));
  console.log(JSON.stringify(report));
 } catch { process.exitCode=1; }
}
