import collections,json,pathlib
p=pathlib.Path('results');c=json.loads((p/'candidates.json').read_text())
rows=[json.loads(l) for f in p.glob('rows-*.jsonl') for l in f.open()]
assert len(rows)==2*len(c['foes'])*(len(c['builds'])*len(c['modes'])+len(c['discovery']))
groups=collections.defaultdict(list)
for r in rows:groups[r['candidate'],r['mode']].append(r)
out=dict(status='paired development screen, not independent promotion',total=len(rows),results=[dict(candidate=k[0],mode=k[1],games=len(v),wins=sum(r['win'] for r in v),rate=sum(r['win'] for r in v)/len(v)) for k,v in groups.items()])
(p/'summary.json').write_text(json.dumps(out,indent=2));print(json.dumps(out))
