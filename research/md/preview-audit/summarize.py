import json,pathlib,collections
p=pathlib.Path('results');m=json.loads((p/'manifest.json').read_text())
r=[json.loads(l) for f in p.glob('rows-*.jsonl') for l in f.read_text().splitlines()]
ev=[x for x in r if x['kind']=='evaluation'];ro=[x for x in r if x['kind']=='rollout']
assert len(ro)==len(m['rosters'])*len(m['rolloutFoes'])
assert len(ev)==len(m['rosters'])*(6*len(m['foes'])+2*len(m['rolloutFoes']))
assert len({(x['roster'],x['foe'],x['side'],x['policy']) for x in ev})==len(ev)
out=[]
for roster in m['rosters']:
 for subset in ('all','rollout-matched'):
  a=[x for x in ev if x['roster']==roster and (subset=='all' or x['rolloutSubset'])]
  for policy in sorted(set(x['policy'] for x in a)):
   if subset=='all' and policy=='public-rollout':continue
   t=[x for x in a if x['policy']==policy];n=len(t)
   base={(x['foe'],x['side']):x for x in a if x['policy']=='original'}
   pairs=collections.Counter('/'.join(map(str,sorted(x['lead']))) for x in t)
   changes=sum(sorted(x['lead'])!=sorted(base[x['foe'],x['side']]['lead']) for x in t)
   out.append(dict(roster=roster,subset=subset,policy=policy,games=n,win_rate=sum(x['win'] for x in t)/n,
    lead_changes=changes,lead_pairs=dict(pairs),bring=[sum(i in x['brought'] for x in t)/n for i in range(6)],
    lead=[sum(i in x['lead'] for x in t)/n for i in range(6)],
    paired_win_delta=sum(x['win']-base[x['foe'],x['side']]['win'] for x in t)/n))
receipt=dict(evaluation_games=len(ev),selection_rollouts=sum(x['trainingGames'] for x in ro),results=out,scope=m['scope'])
(p/'summary.json').write_text(json.dumps(receipt,indent=2));print(json.dumps(receipt))
