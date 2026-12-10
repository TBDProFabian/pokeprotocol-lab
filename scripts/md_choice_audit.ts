// Certify every native choice attempt, including retries hidden by the final fallback count.
import fs from 'node:fs';
import {PS} from '../src/engine/vendor.ts';

const mode=process.argv[2];
const evidenceEnv=process.env.POKEPROTOCOL_BATTLE_EVIDENCE;
process.env.POKEPROTOCOL_BATTLE_EVIDENCE='1';
const choose=PS.Battle.prototype.choose;
const counts={attempts:0,rejected:0,defaults:0};
PS.Battle.prototype.choose=function(side,choice){
 counts.attempts++;
 if(choice==='default')counts.defaults++;
 const accepted=choose.call(this,side,choice);
 if(!accepted)counts.rejected++;
 return accepted;
};
try {
 if(mode==='native')await import('./md_native_audit.ts');
 else if(mode==='policy'){
  process.argv[2]='policy';
  await import('./md_mechanics_audit.ts');
 }else throw Error('Unknown choice audit');
} finally {
 PS.Battle.prototype.choose=choose;
 if(evidenceEnv===undefined)delete process.env.POKEPROTOCOL_BATTLE_EVIDENCE;
 else process.env.POKEPROTOCOL_BATTLE_EVIDENCE=evidenceEnv;
 fs.writeFileSync('../reports/md/'+mode+'-actions.json',JSON.stringify(counts)+'\n');
}
