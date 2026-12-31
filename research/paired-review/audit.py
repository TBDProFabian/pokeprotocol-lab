"""Offline diagnostics. Inputs are the original active, paired and lead artifact directories."""
import json
import sys
from collections import defaultdict
from pathlib import Path

active, paired, lead = map(Path, sys.argv[1:4])
field = json.loads((active/'field.json').read_text())['field']['test']
events = {x['id']: x['event'] for x in field}
rosters = {x['id']: tuple(sorted(p['species'] for p in x['team'])) for x in field}
games = json.loads((active/'holdout.json').read_text())
def lines(path):
    return list(map(json.loads, path.read_text().splitlines()))

pairs = lines(paired/'comparison.jsonl')
probes = lines(lead/'lead.jsonl')
assert len(games) == len(pairs) == 400 and len(probes) == 200
for a,b in zip(games,pairs):
    assert all(a[k] == b[k] for k in ('name','seed','foe'))
    assert a['win'] == b['on']
for a,b,c in zip(games[1::2],pairs[1::2],probes):
    assert a['name']=='g1_4' and all(a[k]==c[k] for k in ('foe','own','seed'))
    assert c['active']==b['on'] and c.get('base',b['off'])==b['off']

def recall(query, bank):
    # Pool repeated games into a single vote per distinct opposing six.
    votes = defaultdict(int)
    event, roster, context = query
    for e,r,c,delta in bank:
        if e!=event and r!=roster and c==context:
            votes[r]+=delta
    return len(votes)>=3 and sum(v>0 for v in votes.values())-sum(v<0 for v in votes.values())>=2

for test,index,baseline in [('swap',2,'base'),('veil',0,'active')]:
    bank=[]
    for row in probes:
        if test not in row:
            continue
        a,b,reserve,_=row['own']
        assert index in (a,b)
        partner=b if a==index else a
        context=(partner,reserve) if test=='swap' else (partner,)
        f=row['foe']
        bank.append((events[f],rosters[f],context,int(row[test])-int(row[baseline])))
    selected=[d for e,r,c,d in bank if recall((e,r,c),bank)]
    print(test,'eligible',len(bank),'all net',sum(t[-1] for t in bank),
          'chosen',len(selected),'rescues',selected.count(1),'regressions',selected.count(-1))
    if test=='swap':
        from collections import Counter
        chosen=[(r,c) for r,(e,f,c,d) in zip([x for x in probes if test in x],bank) if recall((e,f,c),bank)]
        Path("nominations.json").write_text(json.dumps([r["seed"] for r,c in chosen],indent=2))
        print('Against active (swap still uses base policy)', Counter((r['active'],r[test]) for r,c in chosen))
        print('By context',Counter((c,int(r[test])-int(r['active'])) for r,c in chosen))
        print('By event',Counter((events[r['foe']],int(r[test])-int(r['active'])) for r,c in chosen))

# Locate the first divergence in material, distinct from the move choice itself.
from collections import Counter
def material(game,side):
    alive = [4,4]
    turn = 0
    result = {}
    for line in game['events']:
        if line.startswith('|turn|'):
            turn=int(line.split('|')[2])
        if line.startswith('|faint|'):
            alive[int(line.split('|')[2][:2]!=side)]-=1
        result[turn]=tuple(alive)
    return result

for outcome in (1,-1):
    first=Counter()
    for a,b in zip(games,pairs):
        if int(b['on'])-int(b['off'])!=outcome:
            continue
        before,after=(material(x,a['side']) for x in (b,a))
        diff=next((i for i in sorted(before.keys() & after.keys()) if before[i]!=after[i]),None)
        first[diff]+=1
    print('outcome',outcome,'first difference in remaining counts',first)
