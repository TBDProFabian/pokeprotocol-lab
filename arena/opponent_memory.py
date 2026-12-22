"""Local supervised artifact inventory. No transport or policy dependencies."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

FORMAT = 'gen9championsvgc2026regmdots'
SCHEMA = 'pokeprotocol.opponent-memory.v1'
CLEAN = 'owner-paused and drained'
SCOPE = 'bounded supervised serial session; no inferred set identity or permanent hosting certification'
DEX = json.loads((Path(__file__).resolve().parents[1] / 'data/md/dex.json').read_text())
SPECIES = {s['name'] for s in DEX['species']}
MOVES = {m['id'] for m in DEX['moves']}
# Struggle is emitted by the battle engine, not selectable on an OTS roster.
# Keep this exception scoped to observed events, never roster legality.
OBSERVED_MOVES = MOVES | {'struggle'}
TRAINERS = {
    'Zhu Li': ('Reina', dict(current='commander-20261217', antimeta='commander-20261221-antimeta', control='commander-control',
                            competitive='commander-012')),
    'Zhu Li ZhuLChimera': ('Kaede', dict(current='chimera-control', control='chimera-control',
                                      competitive='chimera-012-liquid-voice', exploration='chimera-012-exploration'))
}
COMMON = set('at name hash profile fixture mode'.split())
RECEIPT = set('terminalCount ownerPauseAndDrain attempts reason mode scope'.split())
OTHER = {
    'connection-end': 'attempt reason', 'decision': 'attempt room rqid choice submission serverAcknowledgement',
    'team-upload-requested': 'attempt serverAcknowledgement', 'owner-pause-confirmed': 'attempt',
    'search-state': 'attempt games', 'socket-error': 'attempt', 'reconnect-team-sent': 'serverAcknowledgement',
    'SUPERVISED_READY_PAUSED': 'instruction', 'STOP_NEW_WORK_REQUESTED': 'instruction',
    'OPERATOR_PAUSE_NOW': 'instruction',
}


class Excluded(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Excluded(reason)


def integer(n, low=0, high=10**9):
    return type(n) is int and low <= n <= high


def matches(pattern, value):
    return isinstance(value, str) and re.fullmatch(pattern, value)


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)


def unique(pairs):
    require(len(dict(pairs)) == len(pairs), 'duplicate JSON key')
    return dict(pairs)


def parse(raw):
    try:
        value = json.loads(raw, object_pairs_hook=unique, parse_constant=lambda _: require(False, 'invalid number'))
    except (ValueError, RecursionError):
        raise Excluded('malformed JSON') from None
    require(type(value) is dict, 'expected object')
    return value


def observation(o):
    required = set('schema ownSide previewObserved truncated turns openings events'.split())
    require(type(o) is dict and set(o) - {'rosterFingerprint'} == required and
            o['schema'] == 'pokeprotocol.public-battle-observation.v1', 'invalid observation schema')
    require(o['ownSide'] in ('p1', 'p2', None), 'invalid side')
    require(type(o['previewObserved']) is bool and type(o['truncated']) is bool and
            integer(o['turns']) and type(o['events']) is list and len(o['events']) <= 512, 'invalid coverage')
    if 'rosterFingerprint' in o:
        require(o['ownSide'] and matches('ots-v1:[a-f0-9]{64}', o['rosterFingerprint']), 'invalid fingerprint')
    leads = {'p1': {}, 'p2': {}}
    previous = 0
    active = set()
    for e in o['events']:
        keys = {'side', 'turn', 'event', 'position', 'species'}
        require(type(e) is dict and e.get('event') in ('move', 'switch', 'drag', 'commander'), 'invalid event')
        if e['event'] == 'move':
            keys.add('move')
            require(isinstance(e.get('move'), str) and e['move'] in OBSERVED_MOVES, 'invalid move')
        require(set(e) == keys and e['side'] in ('p1', 'p2') and integer(e['position'], 0, 1)
                and integer(e['turn'], previous, o['turns']) and isinstance(e['species'], str)
                and e['species'] in SPECIES, 'invalid event fields')
        require(e['event'] != 'move' or e['turn'] > 0, 'move before first turn')
        previous = e['turn']
        slot = e['side'], e['position']
        if e['event'] in ('switch', 'drag'):
            active.add(slot)
        elif slot not in active and o['previewObserved']:
            raise Excluded('event before entry')
        if previous == 0 and e['event'] == 'switch':
            leads[e['side']].setdefault(e['position'], e['species'])
    expected = {side: [dict(position=p, species=s) for p, s in sorted(row.items())]
                for side, row in leads.items()}
    require(encode(o['openings']) == encode(expected), 'inconsistent openings')
    return [label for label, bad in [('unknown side', not o['ownSide']), ('no preview', not o['previewObserved']),
            ('truncated', o['truncated']), ('partial opening', len(active) < 4 or any(len(v) != 2 for v in leads.values())),
            ('no observed move', not any(e['event'] == 'move' for e in o['events']))] if bad]


def read_run(directory):
    receipt_path = directory / 'receipt.json'
    require(receipt_path.is_file(), 'missing receipt')
    r = parse(receipt_path.read_text())
    legacy = set(r) == RECEIPT - {'mode'}
    if legacy:
        r['mode'] = 'legacy'
    require(set(r) == RECEIPT and r['scope'] == SCOPE and (legacy or r['mode'] in ('single-set', 'consecutive', 'consecutive-30'))
            and integer(r['attempts'], 1, 4) and integer(r['terminalCount']), 'invalid receipt')
    require(r['ownerPauseAndDrain'] is True and r['reason'] == CLEAN, 'unclean receipt')
    raw = (directory / 'events.jsonl').read_text()
    require(raw.endswith('\n'), 'truncated log')
    rows = [parse(line) for line in raw.split('\n')[:-1]]
    if legacy:
        for row in rows:
            require('mode' not in row, 'mixed legacy schema')
            row['mode'] = 'legacy'
    require(set(rows[-1]) == COMMON | RECEIPT and encode({k: rows[-1][k] for k in r}) == encode(r),
            'missing or mismatched final summary')
    meta = rows[-1]
    require(isinstance(meta['name'], str) and meta['name'] in TRAINERS, 'unknown trainer')
    trainer, fixtures = TRAINERS[meta['name']]
    require(isinstance(meta['profile'], str) and meta['profile'] in fixtures
            and fixtures[meta['profile']] == meta['fixture'] and matches('[a-f0-9]{64}', meta['hash']), 'invalid team')
    terminals, ends, decisions = [], [], set()
    reconnect = r['attempts'] > 1
    for row in rows:
        require(COMMON <= row.keys() and all(row[k] == meta[k] for k in COMMON - {'at'}), 'mixed run')
        require(matches(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}\.[0-9]{3}Z', row['at']), 'invalid time')
        datetime.fromisoformat(row['at'].rstrip('Z'))
        if row is meta:
            break
        tag = row.get('event')
        fields = set(row) - COMMON - {'event'}
        require(len(ends) < r['attempts'], 'events after drain')
        if tag in ('terminal', 'decision'):
            require(matches('battle-' + FORMAT + '-[1-9][0-9]{0,18}', row.get('room')), 'invalid room')
        if 'attempt' in row:
            require(integer(row['attempt'], 1, r['attempts']) and row['attempt'] == len(ends)+1, 'invalid attempt')
        if tag == 'terminal':
            require({'room', 'attempt'} <= fields <= {'room', 'attempt', 'observation', 'outcome'}, 'invalid terminal')
            outcome = row.get('outcome', 'legacy')
            require('outcome' not in row or outcome in ('win', 'loss', 'tie', 'unknown'), 'invalid outcome')
            reasons = observation(row['observation']) if 'observation' in row else ['no observation']
            if outcome in ('legacy', 'unknown'):
                reasons.append(outcome)
            terminals.append(dict(format=FORMAT, trainer=trainer, fixture=meta['fixture'], teamHash=meta['hash'],
                                  room=row['room'], outcome=outcome, observation=row.get('observation'), reasons=reasons))
            continue
        require(isinstance(tag, str) and tag in OTHER, 'unknown or failed run event')
        if tag == 'connection-end':
            if 'code' in row:
                require(integer(row['code'], 0, 65535) and row.get('reason') == 'disconnect', 'invalid disconnect')
                fields.remove('code')
            ends.append(row.get('reason'))
        require(fields == set(OTHER[tag].split()), 'invalid run event fields')
        if 'instruction' in row:
            require(isinstance(row['instruction'], str) and row['instruction'], 'invalid instruction')
        if tag in ('socket-error', 'reconnect-team-sent'):
            reconnect = True
        if 'serverAcknowledgement' in row:
            require(row['serverAcknowledgement'] == 'unknown', 'invalid acknowledgement')
        if tag == 'decision':
            require(row['submission'] == 'sent-locally' and integer(row['rqid']) and
                    isinstance(row['choice'], str) and row['choice'], 'invalid decision')
            decisions.add(row['room'])
        if tag == 'search-state':
            require(integer(row['games']), 'invalid game count')
    require(len(rows) >= 2 and ends == ['disconnect'] * (r['attempts']-1) + [CLEAN] and rows[-2].get('event') == 'connection-end',
            'incomplete connections')
    rooms = {t['room'] for t in terminals}
    require(len(rooms) == r['terminalCount'] and decisions <= rooms, 'incomplete terminals')
    for t in terminals:
        if legacy:
            t['reasons'].append('legacy receipt')
        if reconnect:
            t['reasons'].append('reconnect')
    return terminals


def inventory(directory, run, artifact):
    require(all(matches('[1-9][0-9]{0,19}', x) for x in (run, artifact)), 'invalid source IDs')
    source = dict(run=run, artifact=artifact)
    try:
        rows = read_run(directory)
        return [dict(source=source, **row) for row in rows] or [dict(source=source, reasons=['empty run'])]
    except Excluded as error:
        reason = str(error)
    except (OSError, ValueError, RecursionError):
        reason = 'unreadable or invalid run'
    return [dict(source=source, reasons=[reason])]


def classify(records):
    groups = defaultdict(list)
    diagnostics, evidence = [], []
    for row in records:
        if 'room' in row:
            groups[row['room']].append(row)
        else:
            diagnostics.append(row)
    for group in groups.values():
        variants = {encode({k:v for k,v in row.items() if k not in ('source', 'reasons')}) for row in group}
        if len(variants) > 1:
            diagnostics.extend(dict(row, reasons=row['reasons']+['conflicting room']) for row in group)
            continue
        good = [row for row in group if not row['reasons']]
        diagnostics.extend(row for row in group if row['reasons'])
        if good:
            evidence.append(good[0])
    return evidence, diagnostics


def query(records, fingerprint, trainer=None, team=None, aggregate=False):
    require(matches('ots-v1:[a-f0-9]{64}', fingerprint), 'invalid fingerprint')
    require((aggregate and trainer is team is None) or
            (not aggregate and trainer in ('Reina','Kaede') and matches('[a-f0-9]{64}', team)), 'invalid scope')
    outcomes, openings, moves = Counter(), Counter(), Counter()
    signals = signal_rooms = 0
    for row in classify(records)[0]:
        if not aggregate and (row['trainer'], row['teamHash']) != (trainer, team):
            continue
        o = row['observation']
        if o.get('rosterFingerprint') != fingerprint:
            continue
        outcomes[row['outcome']] += 1
        foe = 'p1' if o['ownSide'] == 'p2' else 'p2'
        openings[' + '.join(x['species'] for x in o['openings'][foe])] += 1
        events = [e for e in o['events'] if e['side'] == foe]
        moves.update(e['species']+' / '+e['move'] for e in events if e['event'] == 'move')
        count = sum(e['event'] == 'commander' for e in events)
        signals += count
        signal_rooms += count > 0
    return dict(samples=sum(outcomes.values()), outcomes=outcomes, openings=openings, moves=moves,
                commanderSignals=signals, roomsWithSignal=signal_rooms)


def checkpoint(records):
    canonical = sorted(set(map(encode, records)))
    digest = hashlib.sha256(encode(canonical).encode()).hexdigest()
    return encode(dict(schema=SCHEMA, sha256=digest, records=[parse(v) for v in canonical]))+'\n'


def load(path):
    if not path.exists():
        return []
    raw = path.read_text()
    obj = parse(raw)
    require(type(obj.get('records')) is list and raw == checkpoint(obj['records']), 'invalid checkpoint')
    return obj['records']


def update(path, directory, run, artifact):
    require(path.resolve() not in [(directory / f).resolve() for f in ('receipt.json','events.jsonl')],
            'input collision')
    records = load(path) + inventory(directory, run, artifact)
    data = checkpoint(records)
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as tmp:
        tmp.write(data)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, path)
    return load(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('ledger', type=Path)
    commands = parser.add_subparsers(dest='command', required=True)
    ingest = commands.add_parser('import')
    ingest.add_argument('directory', type=Path)
    ingest.add_argument('run')
    ingest.add_argument('artifact')
    lookup = commands.add_parser('query')
    lookup.add_argument('fingerprint')
    lookup.add_argument('--trainer')
    lookup.add_argument('--team')
    lookup.add_argument('--aggregate', action='store_true')
    args = parser.parse_args()
    if args.command == 'import':
        rows = update(args.ledger, args.directory, args.run, args.artifact)
        evidence, excluded = classify(rows)
        print(encode(dict(samples=len(evidence), exclusions=[
            dict(source=x['source'], room=x.get('room'), reasons=x['reasons']) for x in excluded])))
    else:
        print(encode(query(load(args.ledger), args.fingerprint, args.trainer, args.team, args.aggregate)))


if __name__ == '__main__':
    try:
        main()
    except Excluded as error:
        raise SystemExit(str(error))
    except (OSError, ValueError, RecursionError):
        raise SystemExit('invalid ledger or local file error')
