import collections,json,pathlib
p=pathlib.Path('results'); c=json.loads((p/'candidates.json').read_text())
rows=[json.loads(l) for f in p.glob('rows-*.jsonl') for l in f.open()]
assert len(rows)==len(c['candidates'])*len(c['screen'])*len(c['modes'])*2
groups=collections.defaultdict(list)
for r in rows:groups[r['candidate'],r['mode']].append(r['win'])
report=[dict(candidate=k[0],mode=k[1],games=len(v),wins=sum(v),rate=sum(v)/len(v)) for k,v in groups.items()]
report.sort(key=lambda x:-x['rate'])
out=dict(status='development screen only',total=len(rows),results=report,limitations=['Existing tournament pool, not untouched validation.','Deployment modes fixed, opponent-aware partner selection uses visible species.','No adaptive mode promotion based on retrospective best outcome.','External PokéSynergy finalist review still required.'])
(p/'summary.json').write_text(json.dumps(out,indent=2));print(json.dumps(out))
