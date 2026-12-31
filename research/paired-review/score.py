"""Score stability and conditional lead trials separately, never pooling old/new seeds."""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

def read(path):
    return list(map(json.loads,Path(path).read_text().splitlines()))

def score(rows,left,right,n):
    groups=defaultdict(dict)
    assert len(rows)==n*7
    for r in rows:
        key=(r.get('name','g1_4'),r['seed'],r['foe'])
        assert type(r[left])==type(r[right])==bool and r['k'] not in groups[key]
        groups[key][r['k']]=int(r[right])-int(r[left])
    assert len(groups)==n
    for key,trial in groups.items():
        assert set(trial)==set(range(7))
        if trial[0]<0:
            print('original loss',key,'new net',sum(trial.values())+1)
    for name in sorted({g[0] for g in groups}):
        trial=[t for g,t in groups.items() if g[0]==name]
        for ks in [range(1),range(1,7)]:
            effects=[sum(t[k] for k in ks) for t in trial]
            print(name,ks,'rescues/ties/regressions',Counter(t[k] for t in trial for k in ks),
                  'net by opening',sorted(Counter(effects).items()))
    return groups

robust=score(read(sys.argv[1]),'off','on',76)
paired=read(sys.argv[2])
assert {k:v[0] for k,v in robust.items()}=={
    (r['name'],r['seed'],r['foe']):int(r['on'])-int(r['off']) for r in paired if r['changed']}
if len(sys.argv)>3:
    rows=read(sys.argv[3])
    score(rows,'keep','swap',38)
    print('new by lead',Counter((tuple(sorted(set(r['own'][:2])-{2})),r['own'][2],
                                  int(r['swap'])-int(r['keep'])) for r in rows if r['k']))
