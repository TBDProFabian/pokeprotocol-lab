"""Run with Python 3 and the extracted public-match and transfer artifact roots."""
import json
from collections import Counter
from pathlib import Path
import sys

def verify(folder, lead):
    panel = Path(folder) / 'panel'
    field = json.loads((panel / 'probe-field.json').read_text())
    assert len(field) == 87
    skip = json.loads((panel / 'quarantine.json').read_text())['excluded']
    assert skip == [7, 68]
    assert [i for i,f in enumerate(field) if any(s['ability'] in ('Illusion','Imposter') or 'Transform' in s['moves'] for s in f['team'])] == skip
    names = ['g1_4'] if lead else ['g1_0','g1_1']
    rows = list(map(json.loads,(panel / ('probe.jsonl' if lead else 'transfer.jsonl')).read_text().splitlines()))
    expected = {(n,k,('froslass-probe-1' if lead else 'transfer-v1')+'|'+str(k)+'|'+str(side)) for n in names for k in range(87) if k not in skip for side in range(2)}
    assert len(rows)==len(expected)
    assert {(x.get('name','g1_4'),x['k'],x['seed']) for x in rows} == expected
    for n in names:
        deltas = Counter()
        wins = trials = rescued = lost = changes = 0
        for x in rows:
            if x.get('name','g1_4') != n:
                continue
            a,b = x['active' if lead else 'win'], x['trial']
            assert type(a) is type(b) is bool
            changed = x['use'] if lead else bool(x['reference'] and x['reference']['base'] != x['reference']['ranked'][0])
            assert changed or a == b
            changes += changed
            wins += a
            trials += b
            rescued += b and not a
            lost += a and not b
            deltas[x['k']] += b-a
        print(n,dict(wins=wins,trials=trials,rescued=rescued,lost=lost,changes=changes,rosters=dict(Counter(deltas.values()))))
    return field

if __name__=='__main__':
    if not __debug__:
        raise RuntimeError('Assertions required')
    first = verify(sys.argv[1], True)
    second = verify(sys.argv[2], False)
    assert first == second
