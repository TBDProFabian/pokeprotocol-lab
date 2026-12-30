// Contrastive episode review and durable workflow checkpoint. This is a
// diagnostic report, not an automatic model approval or a causal explanation.
import fs from 'node:fs';import assert from 'node:assert/strict';import {digest} from './memory.mjs';
const [a,b,out]=process.argv.slice(2);assert(a&&b&&out);
const read=(d,n)=>JSON.parse(fs.readFileSync(d+'/'+n+'.json'));
const exact=read(a,'model'),grade=read(b,'model'),eg=read(a,'gate'),gg=read(b,'gate');
assert.equal(eg.modelDigest,digest(exact));assert.equal(gg.modelDigest,digest(grade));
assert.deepEqual(exact.episodes,grade.episodes);assert(!eg.passed&&!gg.passed);
const episodes=grade.episodes,groups=new Map(),guards={};
for(const e of episodes){
 const f=e.observed.modelFacts,g=groups.get(f.kind)??{n:0,eligible:0,rescued:0,regressed:0,bothWin:0,bothLose:0,sourceFamilies:new Set()};
 g.n++;g.eligible+=Number(e.eligible);g.rescued+=Number(e.outcome==='rescued');g.regressed+=Number(e.outcome==='regressed');g.bothWin+=Number(e.outcome==='both-win');g.bothLose+=Number(e.outcome==='both-lose');g.sourceFamilies.add(e.family);groups.set(f.kind,g);
 for(const p of e.problems)guards[p]=(guards[p]??0)+1;
}
const mechanisms=[...groups].map(([kind,g])=>({...g,sourceFamilies:g.sourceFamilies.size,kind}));
function neighborhood(d,fold){
 const {cases}=read(d,fold);const all=cases.flatMap(c=>c.recommendation.candidates.flatMap(x=>x.matches));
 return {matchedWorkflows:cases.filter(c=>c.recommendation.candidates.some(x=>x.matches.length)).length,
  actualNeighbors:cases.filter(c=>c.recommendation.candidates.some(x=>x.matches.some(m=>m.distances?.length))).length,
  maxFamilySupport:Math.max(0,...all.map(m=>m.families)),maxPositiveEvents:Math.max(0,...all.map(m=>m.positiveEvents))};
}
const examples=episodes.filter(e=>['rescued','regressed'].includes(e.outcome)).map(e=>{
 const f=e.observed.modelFacts;
 return {episodeId:e.id,token:e.token,family:e.family,event:e.event,turn:e.observed.turn,transition:[f.actor,f.from,f.to],unchangedPartner:f.partner,
  result:e.outcome,guardExclusions:e.problems,observedOutcome:[e.baseWin,e.alternativeWin],
  tradeoff:{mechanism:f.kind,conditionalKO:[f.fromDamage.ko,f.toDamage.ko],conditionalKOCeiling:[f.fromDamage.ceiling,f.toDamage.ceiling],
    actorModeledKOThreat:f.actorRisk,partnerModeledKOThreat:f.partnerRisk,combinedConditionalKO:[f.comboBefore,f.comboAfter],
    modeledOrder:[f.fromOrder,f.toOrder],priority:[f.fromPriority,f.toPriority],ownTailwind:f.ownTailwind,oppTailwind:f.oppTailwind,trickRoom:f.speedMode[0]},
  followUp:grade.workflows.find(w=>w.kind===f.kind)?.steps??['Keep episode as unresolved evidence; test a mechanism-specific candidate'],
  status:'unverified hypothesis; terminal pair outcome is observed, mechanism is not proven'};
});
const r={schema:'pokeprotocol.contrastive-reflection-review.v1',sourceIdentity:gg.identity,exactModelDigest:eg.modelDigest,gradedModelDigest:gg.modelDigest,
 mechanismEvidence:mechanisms,guardExclusions:guards,neighborhood:{family:neighborhood(b,'family'),event:neighborhood(b,'event')},
 contrastiveChangedOutcomeEpisodes:examples,checkpoint:{status:'research-complete-no-promotion',stages:[
  {name:'verify prior native receipt and exposed record hashes',status:'complete',sourceRun:52612274993},
  {name:'derive separate episodic reflections and typed procedural memory',status:'complete',episodes:episodes.length},
  {name:'test deterministic contracts',status:'verified-by-test-command'},
  {name:'grouped diagnostic exact and graded by opponent family and source event',status:'complete'},
  {name:'fresh native holdout',status:'not-run',reason:'neither research candidate passed retrospective gateway'},
  {name:'production and live policy',status:'unchanged'}],
 next:{task:'failure-directed candidate generation and broader decision coverage',why:'existing archive is restricted to favorable turns 3-6 and isolated near-baseline move changes; the two old alternative generators produced more losses than rescues. No amount of retrieval over these pairs creates missing counterfactual evidence.',
 guard:'Do not tune on previous holdouts, weaken family/event gates, or start live battles. Design new candidate objectives and decision scopes before generating a small independent native panel.'}}};
fs.writeFileSync(out,JSON.stringify(r)+'\n',{flag:'wx'});console.log(JSON.stringify({mechanisms,guardExclusions:guards,neighborhood:r.neighborhood,contrastiveEpisodes:examples.length},null,2));
