"""Offline paired reports. Never pool conditional decisions with independent samples."""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

def summarize(rows,a,b):
    delta=[int(x[b])-int(x[a]) for x in rows]
    return dict(n=len(rows),before=sum(x[a] for x in rows),after=sum(x[b] for x in rows),
                recovered=delta.count(1),lost=delta.count(-1),net=sum(delta))

def transfer(path):
    shards=[path] if (path/'transfer-panel.json').exists() else [path/f'transfer-{i}' for i in range(4)]
    panels=[(shard/'transfer-panel.json').read_bytes() for shard in shards]
    assert len(set(panels))==1
    panel=json.loads(panels[0])
    rows=[]
    for i,shard in enumerate(shards):
        group=list(map(json.loads,(shard/'transfer.jsonl').read_text().splitlines()))
        if len(shards)>1:
            assert all(x['n']%4==i for x in group)
        rows.extend(group)
    clean=[x for x in rows if not x['unsupported'] and not any(x['declines'])]
    print('no fallback',summarize(clean,'keep','trial'))
    print('no fallback, changed',summarize([x for x in clean if x['context']],'keep','trial'))
    assert len(rows)==2*len(panel)==2*len({x['roster'] for x in panel})
    assert len({x['seed'] for x in rows})==len(rows)
    assert {(x['n'],x['flip']) for x in rows}=={(i,f) for i in range(len(panel)) for f in (True,False)}
    for x in rows:
        assert x['event']==panel[x['n']]['event']
        a,b,c,_=x['own']
        expected={(frozenset((0,2)),3):'1/4',(frozenset((5,2)),1):'6/2'}.get((frozenset((a,b)),c))
        assert x['context']==expected
        if not expected:
            assert x['keep']==x['trial']
    print('pool',len(panel),'events',len({x['event'] for x in rows}),summarize(rows,'keep','trial'))
    for label in ['1/4','6/2','both']:
        cases=[x for x in rows if x['context'] and label in ('both',x['context'])]
        print(label,summarize(cases,'keep','trial'))
        for field in ('event','n','flip'):
            groups=defaultdict(int)
            for x in cases:
                groups[x[field]]+=int(x['trial'])-int(x['keep'])
            print(field,len(groups),sorted(Counter(groups.values()).items()))
            if field=='event' and groups:
                print('worst net excluding one event',sum(groups.values())-max(groups.values()))

def switch(path):
    data=json.loads((path/'switch-check.json').read_text())
    assert [x['i'] for x in data]==list(range(25)) and data[0]['eligible']
    print('original',data[0])
    for label in ['fight','reverse']:
        print(label,summarize([r for r in data[1:] if r['eligible']],'base',label))


def closing(path):
    rows=list(map(json.loads,(path/'closing.jsonl').read_text().splitlines()))
    assert len(rows)==len({(x['name'],x['seed']) for x in rows})==400
    contested=[r for r in rows if r['original'] and r['original']['other']]
    assert json.loads((path/'closing-summary.json').read_text())['games']==400+len(contested)
    for name in ['control','g1_4']:
        eligible=[x for x in rows if x['name']==name and x['original']]
        print(name,'all 2v1',summarize(eligible,'base','alternative'))
        print(name,'alternate available',summarize([x for x in contested if x['name']==name],'base','alternative'))

def destinations(path):
    rows=list(map(json.loads,(path/'destinations.jsonl').read_text().splitlines()))
    meta=json.loads((path/'destinations-summary.json').read_text())
    assert meta['checked']==len(rows) and meta['originals']==400
    print('reverse',summarize(rows,'base','reverse'))
    def duration(events):
        return sum(e.startswith('|turn|') for e in events)
    print('duration changed',sum(duration(x['alternative'])!=duration(x['original']) for x in rows))

def archetypes(path):
    sections=json.loads((path/'archetypes.json').read_text())
    assert [r['name'] for r in sections]==['bossTest','roomTest']
    games=0
    reference=None
    for section in sections:
        name=section['name']
        rows=list(map(json.loads,(path/(name+'.jsonl')).read_text().splitlines()))
        schedule={(x['foe'],x['flip']) for x in rows}
        assert len(schedule)==len(rows)==24
        assert reference is None or reference==schedule
        reference=schedule
        cases=[r for r in rows if r['brought'] and not r['led']]
        games+=len(rows)+len(cases)
        assert section['games']==games
        for x in rows:
            assert x['name']==name and sorted(x['normal']['own'])==sorted(x['paired']['own'])
            if not x['brought'] or x['led']:
                assert x['normal']==x['paired']
        outcomes=[{k:r[k]['win'] for k in ('normal','paired')} for r in rows]
        print(name,'brought',sum(x['brought'] for x in rows),'led',sum(x['led'] for x in rows),
              'changes',len(cases),summarize(outcomes,'normal','paired'))
        for arm in ('normal','paired'):
            values=[x[arm] for x in rows]
            print(arm,'reasons',Counter(x['reason'] for x in values))
            for token in ['Commander','|Trick Room|','|-fieldstart|move: Trick Room']:
                print(token,sum(any(token in line for line in x['mechanics']) for x in values))

def setter(path):
    rows=list(map(json.loads,(path/'setter.jsonl').read_text().splitlines()))
    assert json.loads((path/'setter-summary.json').read_text())['games']==3*len(rows)==105
    assert len({(r['id'],r['flip'],r['i']) for r in rows})==35
    assert len({(r['id'],r['flip']) for r in rows})==5
    for original in (True,False):
        group=[r for r in rows if (r['i']==0)==original]
        assert len(group)==(5 if original else 30)
        outcomes=[{k:r[k]['win'] for k in ('normal','reserve','lead')} for r in group]
        for a,b in [('normal','reserve'),('normal','lead'),('reserve','lead')]:
            print('original' if original else 'additional',a,b,summarize(outcomes,a,b))
        for k in ['normal','reserve','lead']:
            print(k,'used Trick Room',sum(any('|Trick Room|' in e for e in r[k]['mechanics']) for r in group))
        for foe in sorted({r['id'] for r in group}):
            print(foe,[sum(r[k]['win'] for r in group if r['id']==foe) for k in ['normal','reserve','lead']])

for arg in sys.argv[1:]:
    folder=Path(arg)
    if (folder/'transfer-panel.json').exists() or (folder/'transfer-0').is_dir():
        transfer(folder)
    elif (folder/'setter-summary.json').exists():
        setter(folder)
    elif (folder/'archetypes.json').exists():
        archetypes(folder)
    elif (folder/'closing-summary.json').exists():
        closing(folder)
    elif (folder/'destinations-summary.json').exists():
        destinations(folder)
    else:
        switch(folder)
