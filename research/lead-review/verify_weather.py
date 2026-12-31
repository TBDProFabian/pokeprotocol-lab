"""Verify the pinned g1_4 counterfactual panel, for offline diagnostics only."""
import json
from collections import Counter
from pathlib import Path
import sys

def classify(row):
    me = row['side'] + 'a: Froslass'
    events = row['turn']
    assert '|turn|2' not in events
    if row['veil']:
        assert any(s.startswith('|-sidestart|' + row['side']) and 'Aurora Veil' in s for s in events)
        return 'started'
    move = '|move|' + me + '|Aurora Veil|'
    if any(s.startswith(move) for s in events):
        i = next(i for i,s in enumerate(events) if s.startswith(move))
        weather = [s for s in events[:i] if s.startswith('|-weather|')]
        assert 'Snowscape' in weather[-2] and 'Snow Warning' in weather[-2]
        assert 'SunnyDay' in weather[-1] and 'Drought' in weather[-1] and 'Charizard' in weather[-1]
        assert '|-fail|' + me in events[i+1:]
        return 'sun'
    opponent = 'p2' if row['side']=='p1' else 'p1'
    faint = events.index('|faint|' + me)
    attacks = [s for s in events[:faint] if s.startswith('|move|')]
    assert attacks[-1].startswith('|move|' + opponent + 'a: Froslass|Shadow Ball|' + me)
    return 'knockout'

def read(path):
    rows = list(map(json.loads,path.read_text().splitlines()))
    by_seed = {r['seed']:r for r in rows}
    assert len(by_seed)==len(rows)
    return by_seed

if __name__ == '__main__':
    folder = Path(sys.argv[1])
    lead = read(folder/'lead.jsonl')
    weather = read(folder/'weather.jsonl')
    assert len(lead)==200 and set(weather)=={k for k,v in lead.items() if 'veil' in v}
    counts = Counter()
    for seed,row in weather.items():
        assert lead[seed]['activated']==row['veil']
        counts[classify(row)] += 1
    assert counts=={'started':53,'sun':6,'knockout':2}
    print(dict(counts))
