"""Private local diagnostic, never published by CI or used to fit an opponent."""
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys
from research.competitive.replays import parse_public_protocol, MD_TIERS

def summarize(paths):
    seen, rejected, pairs, moves = set(), Counter(), Counter(), Counter()
    accepted = 0
    for path in paths:
        lines = [s.replace(r'\/', '/') for s in path.read_text().splitlines() if s.startswith('|')]
        if [s[6:] for s in lines if s.startswith('|tier|')] not in [[t] for t in MD_TIERS]:
            rejected['wrong or missing tier'] += 1
            continue
        content = '\n'.join(lines)
        key = hashlib.sha256(content.encode()).digest()
        if key in seen:
            rejected['duplicate'] += 1
            continue
        seen.add(key)
        if any('lost due to inactivity' in s for s in lines):
            rejected['timeout'] += 1
            continue
        try:
            record = parse_public_protocol(content)
        except (ValueError, IndexError, KeyError):
            rejected['incomplete or unsupported protocol'] += 1
            continue
        accepted += 1
        for pair in record['leads'].values():
            pairs[' + '.join(sorted(pair))] += 1
        moves.update(m['move'] for t in record['turns'] for m in t['observed_move_executions'])
    return dict(accepted=accepted,excluded=rejected,openingPairsBothSides=pairs,observedMoves=moves)

if __name__ == '__main__':
    files=sorted(Path(sys.argv[1]).glob('*.html'))
    if not files:
        raise SystemExit('No HTML replays found')
    print(json.dumps(summarize(files),indent=2))
