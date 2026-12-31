"""Retrospective shadow veto. Never applies to production or writes to agent memory."""
import json
import sys
from collections import Counter,defaultdict
from pathlib import Path

root=Path(sys.argv[1])
games={(r['name'],r['seed']):r for r in json.loads((root/'holdout.json').read_text())}
field={x['id']:x for x in json.loads((root/'field.json').read_text())['field']['test']}
data=defaultdict(dict)
for row in map(json.loads,Path(sys.argv[2]).read_text().splitlines()):
    key=row['name'],row['seed']
    assert key in games and games[key]['foe']==row['foe'] and row['k'] not in data[key]
    data[key][row['k']]=int(row['on'])-int(row['off'])
assert len(data)==76 and all(set(x)==set(range(7)) for x in data.values())

def signature(game):
    opening=game['opening']
    def action(s):
        return tuple(s.split()[:2]) if s.startswith('move') else ('switch',)
    return (game['name'],tuple(game['own'][:2]),*(tuple(map(action,opening[k].split(', '))) for k in ['base','choice']))

def identity(game):
    f=field[game['foe']]
    return f['event'],tuple(sorted(x['species'] for x in f['team']))

def veto(game):
    e,r=identity(game)
    bank=defaultdict(int)
    for key,delta in data.items():
        past=games[key]
        other,team=identity(past)
        if other!=e and team!=r and signature(past)==signature(game):
            bank[team]+=sum(delta[k] for k in (1,2,3))
    return sum(v<0 for v in bank.values())>=2 and not any(v>0 for v in bank.values())

chosen=[k for k in data if veto(games[k])]
print('vetoes',len(chosen),Counter(signature(games[k]) for k in chosen))
print('impact vs active on seeds 4-6',Counter(-data[key][k] for key in chosen for k in (4,5,6)))

# Post-hoc candidate only. Report all matching rows, including neutral and beneficial cases.
def protect_to_fake_out(g):
    if g['name']!='g1_4' or 2 not in g['own'][:2]:
        return False
    i=g['own'].index(2)
    a,b=[g['opening'][k].split(', ') for k in ('base','choice')]
    return a[1-i]==b[1-i] and a[i]=='move 2' and b[i].startswith('move 1 ')

matches=[key for key in data if protect_to_fake_out(games[key])]
print('post-hoc Protect to Fake Out',len(matches),'distinct rosters',len({identity(games[k])[1] for k in matches}))
for ks in (range(1),range(1,7)):
    print('effect of keeping Protect',Counter(-data[key][k] for key in matches for k in ks))
