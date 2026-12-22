import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {holdout} from '../panel.mjs';
import {fixture} from '../../shadow/shadow.mjs';
import manifest from '../manifest.json' with {type:'json'};

const read=path=>fs.readFileSync(path,'utf8');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const root='research/four/';
const sources=['run.mjs','select.mjs','panel.mjs'].map(f=>read(root+f));
const foes=holdout();
assert.deepEqual(foes.map(f=>f.features.baseKey),manifest.panel);
const four=g=>[...g.choice.slice(5)].sort().join('');
const leads=g=>[...g.choice.slice(5,7)].sort().join('');
const count=(rows,f)=>rows.filter(f).length;
function sign(rows,x,y){
 const sums=[...Map.groupBy(rows,r=>r.index).values()].map(pair=>
  pair.reduce((n,r)=>n+Number(r[y].win)-Number(r[x].win),0));
 const positive=count(sums,n=>n>0),negative=count(sums,n=>n<0);
 const n=positive+negative;
 let tail=1,term=1;
 for(let i=1;i<=Math.min(positive,negative);i++){
  term*=(n-i+1)/i;
  tail+=term;
 }
 return {positive,negative,tied:sums.length-n,p:Math.min(1,2*tail/2**n)};
}
function compare(rows,x,y){
 const gains=count(rows,r=>!r[x].win&&r[y].win);
 const regressions=count(rows,r=>r[x].win&&!r[y].win);
 return {gains,regressions,net:gains-regressions,
  fourChanges:count(rows,r=>four(r[x])!==four(r[y])),
  leadChanges:count(rows,r=>leads(r[x])!==leads(r[y])),
  sign:sign(rows,x,y)};
}
function summary(rows){
 const out={n:rows.length};
 for(const arm of ['A','B','C']){
  const games=rows.map(r=>r[arm]);
  const wins=count(games,g=>g.win);
  out[arm]={wins,losses:games.length-wins,
   omissions:games.flatMap(g=>g.omitted).length,
   gamesMissingCounter:count(games,g=>g.omitted.length)};
 }
 for(const [x,y] of ['AB','AC','BC'])out[x+y]=compare(rows,x,y);
 return out;
}
const results=[];
for(const [shard,[trainer,profile]] of [['Reina','current'],['Reina','antimeta'],['Kaede','current']].entries()){
 const {myTeam,teamHash}=fixture(trainer,profile);
 assert.equal(teamHash,manifest.teams[shard]);
 const rows=[];
 let attempts=0;
 for(const {index,features} of foes){
  const {body,checksum}=JSON.parse(read('reports/four/'+shard+'-'+index+'.json'));
  assert.equal(checksum,digest(body));
  assert.equal(body.key,digest([manifest,shard,index,...sources]));
  assert.equal(body.totals.games,6);
  assert.deepEqual(body.rows.map(r=>r.A.side),['p1','p2']);
  attempts+=body.totals.attempts;
  for(const r of body.rows)rows.push({...r,index,features});
 }
 const group=key=>Object.fromEntries([...Map.groupBy(rows,key)].map(([k,v])=>[k,summary(v)]));
 const tags=[...new Set(rows.flatMap(r=>r.features.tags))].sort();
 const byTag=Object.fromEntries(tags.map(t=>[t,summary(rows.filter(r=>r.features.tags.includes(t)))]));
 const leadFrequency={};
 for(const arm of ['A','B','C']){
  const groups=Map.groupBy(rows,r=>leads(r[arm]));
  leadFrequency[arm]=Object.fromEntries([...groups].sort((a,b)=>b[1].length-a[1].length)
   .map(([k,v])=>[k,{games:v.length,wins:count(v,r=>r[arm].win)}]));
 }
 const byPlan=group(r=>r.features.plan),overall=summary(rows);
 const recommend=['AB','AC'].filter(k=>overall[k].net>0&&overall[k].sign.p<=.05/6&&
  Object.values(byPlan).every(v=>v[k].net>=-2));
 // Exploratory only. These subsets select individual games after preview.
 const switches={};
 for(const [x,y] of ['AB','AC','BC']){
  const subset=rows.filter(r=>four(r[x])===four(r[y])&&leads(r[x])!==leads(r[y]));
  const {sign:unused,...changes}=compare(subset,x,y);
  switches[x+y]=changes;
 }
 results.push({trainer,profile,teamHash,slots:myTeam.map(s=>s.species),attempts,overall,recommend,
  leadFrequency,sameFourDifferentLead:switches,byPlan,byTag});
}
fs.writeFileSync(root+'results.json',JSON.stringify(results,null,1)+'\n');
