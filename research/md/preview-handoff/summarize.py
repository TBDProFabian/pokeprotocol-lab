import collections, json, pathlib
root=pathlib.Path('results')
rows=[json.loads(l) for p in root.glob('rows-*.jsonl') for l in p.open()]
assert len(rows)==9000 and all(not r['invalid'] and r['endedBy']!='turncap' for r in rows)
pairs=collections.defaultdict(list)
for r in rows:pairs[r['opponent'],r['side'],r['seed']].append(r)
assert len(pairs)==1000 and all(len(v)==9 for v in pairs.values())
modes=collections.defaultdict(list)
for r in rows:modes[r['mode']].append(r)
def report(rs):
 return dict(games=len(rs),wins=sum(r['win'] for r in rs),rate=sum(r['win'] for r in rs)/len(rs),coreLeads=sum(set(r['lead'])=={0,1} for r in rs),coreBrought=sum({0,1}<=set(r['order']) for r in rs))
base=modes['baseline']; adapt=modes['adaptive']
deltas=[]; no_bonus_leads=0; ties=0; alternatives=[]
for key,rs in pairs.items():
 b=next(r for r in rs if r['mode']=='baseline')
 a=next(r for r in rs if r['mode']=='adaptive')
 deltas.append(a['win']-b['win'])
 trace=b['trace'];scores=trace['leadScores']
 if scores:
  ordered=sorted(scores,key=lambda s:s['score']-(trace['coreBonus'] if set(s['pair'])=={0,1} else 0),reverse=True)
  no_bonus_leads+=int(set(ordered[0]['pair'])=={0,1})
  ties+=int(len(scores)>1 and abs(scores[0]['score']-scores[1]['score'])<1e-10)
 fixed=[r for r in rs if r['mode'].startswith('fixed-')]
 alternatives.append(dict(opponent=b['opponent'],side=b['side'],baseline=b['win'],adaptive=a['win'],baselineLead=b['lead'],adaptiveLead=a['lead'],fixed=[dict(lead=r['lead'],result=r['win']) for r in fixed]))
out=dict(scope='paired original tournament seeds; one game per side per opponent per arm; fixed-four counterfactuals exploratory; no selection based on this benchmark',baseline=report(base),adaptive=report(adapt),partners=report(modes['partners']),paired=dict(improved=sum(x>0 for x in deltas),worse=sum(x<0 for x in deltas),same=sum(x==0 for x in deltas)),noLeadBonusCoreSelections=no_bonus_leads,scoreTies=ties,originalReproduction=dict(expectedWins=373,expectedCoreLeads=962,match=sum(r['win'] for r in base)==373 and sum(set(r['lead'])=={0,1} for r in base)==962),alternatives=alternatives)
(root/'summary.json').write_text(json.dumps(out,indent=2))
print(json.dumps({k:v for k,v in out.items() if k!='alternatives'}))
