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
    panel=json.loads((path/'transfer-panel.json').read_text())
    rows=list(map(json.loads,(path/'transfer.jsonl').read_text().splitlines()))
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

for arg in sys.argv[1:]:
    folder=Path(arg)
    if (folder/'transfer-panel.json').exists():
        transfer(folder)
    elif (folder/'closing-summary.json').exists():
        closing(folder)
    elif (folder/'destinations-summary.json').exists():
        destinations(folder)
    else:
        switch(folder)
