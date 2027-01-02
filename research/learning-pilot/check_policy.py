"""Check reused-seed parity then summarize the two additional simulator seeds separately."""
from pathlib import Path
import json,sys
from collections import Counter
from audit import audit

def components(p,reference):
    games=[]
    by_seed={x['seed']:x for x in reference}
    hashes=set()
    snapshots=set()
    schedules=set()
    for k in range(3):
        src=p/f'context-{k}'
        summary=json.loads((src/'summary.json').read_text())
        snapshots.add((src/'memory-v2.json').read_bytes())
        schedules.add((src/'schedule.json').read_bytes())
        rows=list(map(json.loads,(src/'comparison.jsonl').read_text().splitlines()))
        assert len(rows)==58 and len({x['seed'] for x in rows})==58
        assert summary['k']==k and summary['total']['games']==len(rows)*12
        for x in rows:
            assert x['k']==k and x['token'] not in hashes
            hashes.add(x['token'])
            assert set(x['results'])==set(summary['modes'])
            original=by_seed[x['seed']]
            assert original['foe']==x['foe']
            if k==0:
                for tag in 'ABCD':
                    for key in ('hash','win','changes'):
                        assert x['results'][tag][key]==original['results'][tag][key]
        games+=rows
    assert len(snapshots)==len(schedules)==1
    print('verified v2',[(x['key'],x['direction']) for x in json.loads(next(iter(snapshots)))['lessons'] if x['accepted']])
    for fresh in [False,True]:
        subset=[x for x in games if bool(x['k'])==fresh]
        print('additional seeds' if fresh else 'pilot seeds',len(subset))
        for mode in summary['modes']:
            group=[x['results'][mode] for x in subset]
            delta=[int(x['results'][mode]['win'])-int(x['results']['A']['win']) for x in subset]
            by_foe=Counter()
            for x,d in zip(subset,delta):
                by_foe[x['foe']]+=d
            print(mode,'wins',sum(r['win'] for r in group),'rescues',delta.count(1),'losses',delta.count(-1),
                  'changed moves',sum(r['changes'] for r in group),
                  'positive/negative rosters',sum(x>0 for x in by_foe.values()),sum(x<0 for x in by_foe.values()))
        for before,after in [('B','calibrated'),('B','D'),('B','adaptive'),('adaptive','combined'),('adaptive','verifiedOnly')]:
            print(before,after,'different logs',sum(x['results'][before]['hash']!=x['results'][after]['hash'] for x in subset))
    return games

if __name__=='__main__':
    components(Path(sys.argv[2]),audit(Path(sys.argv[1])))
