import json,collections,pathlib
p=pathlib.Path('results');d=json.loads((p/'delta.json').read_text())
rows=[json.loads(l) for f in p.glob('battles-*.jsonl') for l in f.open()]
assert all(not r['invalid'] and r['endedBy']!='turncap' for r in rows)
n=len(d['newCut']);cut=sum(1 for x in json.loads((p/'validated.json').read_text()) if x['place']<=16)
expected=2*(len(d['newHalf'])+18*n+n*(cut-n)+n*(n-1)//2)
assert len(rows)==expected,(len(rows),expected)
groups=collections.defaultdict(list)
for r in rows:
 if r['scope']!='new-top16-league': groups[r['scope'],r['candidate'],r['mode']].append(r)
rates=[dict(scope=k[0],candidate=k[1],mode=k[2],games=len(v),wins=sum(r['winner']==r['candidate'] for r in v),ties=sum(r['winner'] is None for r in v)) for k,v in groups.items()]
out=dict(total=len(rows),published=d['published'],valid=d['valid'],newHalf=len(d['newHalf']),newCut=n,excluded=len(d['excluded']),rates=rates,scopeCounts=dict(collections.Counter(r['scope'] for r in rows)))
(p/'summary.json').write_text(json.dumps(out,indent=2))
print(json.dumps(out))
