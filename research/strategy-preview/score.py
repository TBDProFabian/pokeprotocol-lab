"""Verify all shards before summarizing. Use Python 3 with assertions enabled."""
import json,sys
from collections import Counter,defaultdict
from pathlib import Path

def check(folder):
    games=attempts=0
    rows=[]
    manifest=None
    for shard in range(4):
        p=folder/f'strategy-{shard}'
        info=json.loads((p/'strategy-summary.json').read_text())
        assert info['shard']==shard
        field=json.loads((p/'field.json').read_text())['field']['test']
        keys=[(r['id'],r['event']) for i,r in enumerate(field) if i%6]
        if manifest is None:
            manifest=keys
        assert keys==manifest and len(keys)==len(set(keys))==56
        group=list(map(json.loads,(p/'strategy.jsonl').read_text().splitlines()))
        assert len(group)==52
        assert info['total']['games']==52+sum(r['advice']['changed'] for r in group)
        games+=info['total']['games']
        attempts+=info['total']['attempts']
        rows.extend(group)
    assert len({r['seed'] for r in rows})==len(rows)==208
    for team in ('room','rain','sand','psychic','commander'):
        a=[r for r in rows if r['name']==team]
        keys={(r['foe'],r['event']) for r in a}
        assert keys<=set(manifest) and len(keys)==(56 if team=='room' else 12)
        assert {(x['foe'],x['event'],x['flip']) for x in a}=={(*key,side) for key in keys for side in (False,True)}
        for x in a:
            ad=x['advice']
            assert all(len(s)==len(set(s))==4 and set(s)<=set(range(1,7)) for s in (ad['original'],ad['next']))
            assert ad['changed']==(ad['original']!=ad['next'])
            if not ad['changed']:
                assert x['keep']==x['trial']
            if team=='commander':
                assert not ad['changed']
        print(team, 'events',len({r['event'] for r in a}),Counter(r['advice']['reason'] for r in a))
        report(a)
        for reason in sorted({r['advice']['reason'] for r in a if r['advice']['changed']}):
            changes=[r for r in a if r['advice']['reason']==reason]
            print(reason)
            report(changes)
            if team=='room':
                print('own Trick Room turn one', [sum(any(e.startswith('|move|') and '|Trick Room|' in e for e in r[k]['markers']) for r in changes) for k in ['keep','trial']])
    print('total',games,attempts)
    return rows

def report(a):
    delta=[int(r['trial']['win'])-int(r['keep']['win']) for r in a]
    print('n, before, after, recovered, lost',len(a),sum(x['keep']['win'] for x in a),
          sum(x['trial']['win'] for x in a),delta.count(1),delta.count(-1))
    for k in ['event','foe','flip']:
        by=defaultdict(int)
        for r,d in zip(a,delta):
            by[r[k]]+=d
        print(k,dict(Counter(by.values())),'worst leave-one-out',sum(delta)-max(by.values()))

if __name__=='__main__':
    check(Path(sys.argv[1]))
