from pathlib import Path
import json,collections
root=Path('reports/froslass-active')
read=lambda n:json.loads((root/(n+'.json')).read_text())
r=read('report');stats=read('active')['stats']
assert r['frozen']==read('freeze') and r['frozen']['policy']=='froslass-active-v1'
assert [s['label'] for s in r['summary']]==['screen','offspring','selection','holdout','alternative-leads','without-core','featured']
counts=collections.Counter()
for stage in r['summary']:
    rows=read(stage['label'])
    assert len(rows)==stage['scoredGames']
    assert {n:sum(x['win'] for x in rows if x['name']==n) for n in stage['wins']}==stage['wins']
    if stage['label']=='holdout':
        assert [x for x in rows if x['name']=='control']==read('repeats')
        rows+=read('repeats')
    for x in rows:
        assert x['evidence']['valid']
        a=x['opening']
        counts['games']+=1
        counts['attempts']+=x['evidence']['attempts']
        counts['changed']+=a['base']!=a['choice']
        if a['choice']!=a['base']:
            assert a['reason']=='override' and a['gap']<=.01 and a['eligible'] and a['choice'] in a['choices']
assert counts['games']==stats['games']==r['total']['games']
assert counts['attempts']==r['total']['attempts'] and counts['changed']==stats['changed']
print('VERIFIED',counts,stats)
print((root/'challenger.txt').read_text())
