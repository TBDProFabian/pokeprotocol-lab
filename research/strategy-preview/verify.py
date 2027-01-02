"""Pass the parent containing the strategy-0..3 and confirm-0..2 directories."""
from score import check
from pathlib import Path
from collections import Counter,defaultdict
import json,sys

def paired(group,left,right):
    deltas=defaultdict(int)
    votes=Counter()
    opening=defaultdict(int)
    for r in group:
        delta=int(r[right]['win'])-int(r[left]['win'])
        deltas[r['foe']]+=delta
        votes[delta]+=1
        opening[r['seed']]+=delta
    print(left,right,'recovered',votes[1],'lost',votes[-1],
          'net',sum(deltas.values()),'net by roster',dict(sorted(deltas.items())),
          'opening net',dict(Counter(opening.values())))

def verify(folder):
    baseline=check(folder)
    cases={r['seed']:r for r in baseline if r['advice']['changed'] or
           (r['name']=='rain' and r['advice']['reason']=='preserve-four')}
    assert len(cases)==33
    rows=[]
    for shard in range(3):
        p=folder/f'confirm-{shard}'
        summary=json.loads((p/'confirmation-summary.json').read_text())
        part=list(map(json.loads,(p/'confirmation.jsonl').read_text().splitlines()))
        assert summary['shard']==shard
        assert summary['total']['games']==sum(2+int(r['reserve'] is not None) for r in part)
        rows+=part
    assert len(rows)==len({r['token'] for r in rows})==231
    assert {(r['seed'],r['i']) for r in rows}=={(s,i) for s in cases for i in range(7)}
    for r in rows:
        src=cases[r['seed']]
        assert all(src[k]==r[k] for k in ('name','foe','flip'))
        assert [i+1 for i in r['keep']['own']]==src['advice']['original']
        if r['name']=='room':
            assert not r['reserve'] and [i+1 for i in r['lead']['own']]==src['advice']['next']
        else:
            assert r['reserve']['own'][:3]==r['keep']['own'][:3]
            assert r['reserve']['own'][3]==2 and r['lead']['own'][:2]==[2,4]
            assert sorted(r['lead']['own'])==sorted(r['reserve']['own'])
        if r['i']==0:
            assert all(r['keep'][k]==src['keep'][k] for k in ('win','choice'))
            if r['name']=='room':
                assert all(r['lead'][k]==src['trial'][k] for k in ('win','choice'))
    for team in ('room','rain'):
        for fresh in (False,True):
            group=[r for r in rows if r['name']==team and bool(r['i'])==fresh]
            print(team,'fresh',fresh,'observations',len(group))
            for arm in ('keep','lead','reserve') if team=='rain' else ('keep','lead'):
                marker='|Trick Room|' if team=='room' else '|Electro Shot|'
                print(arm,'wins',sum(r[arm]['win'] for r in group),'used move',
                      sum(any(marker in e for e in r[arm]['markers']) for r in group))
            paired(group,'keep','lead')
            if team=='rain':
                paired(group,'keep','reserve')
                paired(group,'reserve','lead')
    return rows

if __name__=='__main__':
    verify(Path(sys.argv[1]))
