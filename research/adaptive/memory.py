"""Private local bridge. Emit only scoped opening pairs and results to the child pipe."""
from pathlib import Path
import json
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'arena'))
import opponent_memory as ledger


def project(rows, simulated=False):
    evidence, excluded = ledger.classify(rows)
    if simulated and excluded:
        raise ValueError('unexpected synthetic conflict')
    result = []
    for row in evidence:
        obs = row['observation']
        if row['format'] != ledger.FORMAT or not obs.get('rosterFingerprint'):
            continue
        if simulated:
            if obs['schema'] != 'synthetic.openings.v1':
                raise ValueError('unexpected synthetic schema')
        elif ledger.observation(obs):
            continue
        own = obs['ownSide']
        foe = 'p2' if own == 'p1' else 'p1'
        def pair(side):
            return sorted(x['species'] for x in obs['openings'][side])
        result.append(dict(trainer=row['trainer'], teamHash=row['teamHash'],
                           fingerprint=obs['rosterFingerprint'], own=pair(own), foe=pair(foe),
                           outcome=row['outcome']))
    return result


def snapshot(source):
    if source != '--synthetic':
        return project(ledger.load(Path(source)))
    # Simulations have verified selections, no supervised receipt. Keep them isolated.
    rows = json.load(sys.stdin)
    with TemporaryDirectory() as directory:
        path = Path(directory) / 'synthetic.json'
        path.write_text(ledger.checkpoint(rows))
        return project(ledger.load(path), simulated=True)


if __name__ == '__main__':
    try:
        print(json.dumps(snapshot(sys.argv[1])))
    except (ledger.Excluded, ValueError, KeyError, TypeError, OSError, IndexError):
        raise SystemExit('incompatible memory')
