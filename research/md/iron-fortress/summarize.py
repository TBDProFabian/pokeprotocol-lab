import json,pathlib,collections
p=pathlib.Path('results')
c=json.loads((p/'candidates.json').read_text())
r=[json.loads(l) for f in p.glob('rows-*.jsonl') for l in f.read_text().splitlines()]
assert len(r)==len(c['builds'])*len(c['foes'])*2
assert len({(x['candidate'],x['foe'],x['side']) for x in r})==len(r)
out=[]
for t in c['builds']:
 a=[x for x in r if x['candidate']==t['id']]
 n=len(a)
 groups=collections.defaultdict(list)
 for x in a:groups[x['foe'].split('/')[0]].append(x['win'])
 out.append(dict(id=t['id'],games=n,wins=sum(x['win'] for x in a),rate=sum(x['win'] for x in a)/n,bring=[sum(i in x['brought'] for x in a)/n for i in range(6)],lead=[sum(i in x['lead'] for x in a)/n for i in range(6)],mega_rate=sum(x['megaTurn'] is not None for x in a)/n,worst_event=min(sum(v)/len(v) for v in groups.values()),named_wolfe=[x['win'] for x in a if 'wolfe' in x['foe'].lower()]))
out.sort(key=lambda x:-x['rate'])
receipt=dict(games=len(r),opponents=len(c['foes']),results=out,scope='paired Commander steel-slot screening; not independent live or Pokesynergy validation; no promotion')
(p/'summary.json').write_text(json.dumps(receipt,indent=2))
print(json.dumps(receipt))
