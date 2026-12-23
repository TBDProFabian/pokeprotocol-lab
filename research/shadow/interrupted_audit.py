"""Offline only. Counts for review, never evidence for training or a replacement receipt."""
import fcntl
import os
from contextlib import contextmanager
import json
import sys
from collections import Counter
from pathlib import Path

import cycle
from cycle import ledger as L


def check(condition):
    if not condition:
        raise ValueError('unsupported session')


def inspect_session(receipt, raw):
    check(set(receipt) == L.RECEIPT and receipt['scope'] == L.SCOPE
          and receipt['mode'] in ('single-set', 'consecutive', 'consecutive-30')
          and receipt['ownerPauseAndDrain'] is False and receipt['reason'] != L.CLEAN
          and L.integer(receipt['attempts'], 1, 1) and L.integer(receipt['terminalCount']))
    check(raw.endswith('\n'))
    *events, summary = [L.parse(line) for line in raw.split('\n')[:-1]]
    check(set(summary) == L.COMMON | L.RECEIPT and
          L.encode({k: summary[k] for k in receipt}) == L.encode(receipt))
    trainer, profiles = L.TRAINERS[summary['name']]
    check(profiles[summary['profile']] == summary['fixture'] and L.matches('[a-f0-9]{64}', summary['hash']))
    decided, terminals, candidates = set(), set(), {}
    stopped = False
    for row in events:
        check(all(row[k] == summary[k] for k in L.COMMON - {'at'}))
        tag = row['event']
        check(tag not in ('socket-error', 'reconnect-team-sent'))
        if 'attempt' in row:
            check(L.integer(row['attempt'], 1, 1))
        if tag in ('adapter-failure', 'protocol-failure', 'connection-end', 'TRIAL_STOPPED'):
            stopped = True
            continue
        if tag == 'terminal':
            room = row['room']
            check(not stopped and room not in terminals and row['attempt'] == 1
                  and L.matches('battle-' + L.FORMAT + '-[1-9][0-9]{0,18}', room))
            terminals.add(room)
            obs = row.get('observation')
            if (room in decided and row.get('outcome') in ('win', 'loss', 'tie')
                    and obs and not L.observation(obs) and obs.get('rosterFingerprint')):
                candidates[room] = trainer, row['outcome']
            continue
        check(tag in L.OTHER)
        if tag != 'decision':
            continue
        check(not stopped and row['submission'] == 'sent-locally' and row['room'] not in terminals)
        decided.add(row['room'])
    check(len(terminals) == receipt['terminalCount'])
    return trainer, terminals, candidates


@contextmanager
def open_directory(root):
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    try:
        yield fd
    finally:
        os.close(fd)


def regular(path):
    check(not path.is_symlink() and path.is_file())
    return path


def report(root):
    root = cycle.private_root(root)
    with open_directory(root) as handle:
        fcntl.flock(handle, fcntl.LOCK_SH | fcntl.LOCK_NB)
        known = {r['room'] for r in L.load(regular(root/'ledger.json')) if 'room' in r}
        sessions = root/'sessions'
        check(not sessions.is_symlink() and sessions.is_dir())
        totals, seen, pending = Counter(), Counter(), {}
        for folder in sessions.iterdir():
            check(not folder.is_symlink() and folder.is_dir() and L.matches('[a-f0-9]{32}', folder.name))
            try:
                receipt = L.parse(regular(folder/'receipt.json').read_text())
                if receipt.get('ownerPauseAndDrain') is True and receipt.get('reason') == L.CLEAN:
                    continue
                trainer, rooms, outcomes = inspect_session(receipt, regular(folder/'events.jsonl').read_text())
            except (ValueError, KeyError, TypeError, AttributeError, L.Excluded):
                totals['unreviewedSessions'] += 1
                continue
            totals[trainer+'InterruptedSessions'] += 1
            totals[trainer+'Terminals'] += len(rooms)
            seen.update(rooms)
            pending.update(outcomes)
        for room, (trainer, outcome) in pending.items():
            if room in known or seen[room] != 1:
                totals['overlapRooms'] += 1
            else:
                totals[trainer+'ReviewOnly_'+outcome] += 1
        return dict(scope='local sessions only', trainingAdded=0, counts=dict(totals))


if __name__ == '__main__':
    try:
        print(json.dumps(report(Path(sys.argv[1])), sort_keys=True))
    except Exception:
        sys.exit('Audit unavailable. Check idle vault, checkpoint and session files locally.')
