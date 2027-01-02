"""Run against a completed pilot artifact. Python 3, assertions enabled."""
from pathlib import Path
import json,sys,hashlib
from collections import Counter

def audit(p):
    read=lambda name:json.loads((p/(name+'.json')).read_text())
    rows=lambda name:list(map(json.loads,(p/(name+'.jsonl')).read_text().splitlines()))
    summary=read('pilot')
    snapshot=read('memory-v1')
    split=read('partition')
    assert snapshot['pilotSplit']==split
    field=read('field')['field']['test']
    assert len(set(sum(split.values(),[])))==len(field)==sum(map(len,split.values()))
    for f in field:
        assert len([s for s in split if f['id'] in split[s]])==1
    events={k:{r['event'] for r in field if r['id'] in ids} for k,ids in split.items()}
    assert sum(map(len,events.values()))==len(set.union(*events.values()))
    print('events', {k:len(v) for k,v in events.items()},'rosters',{k:len(v) for k,v in split.items()})
    probes=rows('reflection')
    assert all(x['stage'] in ('train','verify') and x['foe'] in split[x['stage']] for x in probes)
    print('probes',Counter(x['stage'] for x in probes),Counter(x['kind'] for x in probes))
    print('lessons',[(l['key'],l['direction'],l['accepted']) for l in snapshot['lessons']])
    games=rows('evaluation')
    assert all(g['foe'] in split['test'] for g in games)
    assert len(games)==len(set(x['seed'] for x in games))==summary['counts']['test']
    assert len(probes)+sum(summary['counts'].values())+3*len(games)==summary['total']['games']
    print(summary)
    for mode in games[0]['results']:
        current=[x['results'][mode] for x in games]
        moves=[d for x in current for d in x['moves']]
        assert all(d['turn']>1 and d['pick'] in (d['choice'],d['base']) for d in moves)
        assert all(not d.get('key') or any(l['key']==d['key'] and l['accepted'] for l in snapshot['lessons']) for d in moves)
        for x in games:
            if not x['results'][mode]['changes']:
                assert x['results'][mode]['hash']==x['results']['A']['hash']
        print(mode,'wins',sum(x['win'] for x in current),'turns',len(moves),'changes',sum(x['changes'] for x in current),
              'games changed',sum(x['changes']>0 for x in current),'recall',sum(d['reason']=='memory' for d in moves),
              'memory actions',sum(bool(d.get('changedByMemory')) for d in moves),'goals',dict(Counter(d['goal'] for d in moves)))
        for compare in ['A']+(['B','C'] if mode=='D' else []):
            delta=[int(g['results'][mode]['win'])-int(g['results'][compare]['win']) for g in games]
            print(mode,compare,'rescues',delta.count(1),'regressions',delta.count(-1),'different logs',
                  sum(g['results'][mode]['hash']!=g['results'][compare]['hash'] for g in games))
    return games

if __name__=='__main__':
    audit(Path(sys.argv[1]))
