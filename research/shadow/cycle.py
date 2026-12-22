"""Owner-only incremental ingestion and offline preview inspection (POSIX)."""
import argparse
from collections import Counter
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import laptop

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'adaptive'))
from memory import ledger, project


class WorkflowError(ValueError):
    """Only fixed messages suitable for local display."""


def check(ok, message):
    if not ok:
        raise WorkflowError(message)


def private_root(root):
    check(root.is_absolute() and not root.is_symlink() and root.is_dir(), 'need absolute private directory')
    root = root.resolve(strict=True)
    for parent in (root, *root.parents):
        git = parent / '.git'
        check(not (git.is_file() or (git / 'HEAD').exists()), 'storage inside Git')
    info = root.stat()
    check(info.st_uid == os.getuid() and not info.st_mode & 0o077, 'require owner-only directory (0700)')
    return root


def batches(inbox):
    check(inbox.is_dir() and not inbox.is_symlink(), 'missing or unsafe inbox')
    for run in sorted(inbox.iterdir()):
        check(run.is_dir() and not run.is_symlink() and ledger.matches('[1-9][0-9]{0,19}', run.name),
              'expected numeric run directory')
        for artifact in sorted(run.iterdir()):
            check(artifact.is_dir() and not artifact.is_symlink(), 'unsafe artifact directory')
            for name in ('events.jsonl', 'receipt.json'):
                item = artifact / name
                check(not item.is_symlink() and (not item.exists() or item.is_file()), 'unsafe receipt input')
            yield ledger.inventory(artifact, run.name, artifact.name)


def local_batch(directory):
    check(not directory.is_symlink() and directory.is_dir() and
          ledger.matches('[a-f0-9]{32}', directory.name), 'Unsafe local session')
    for name in ('receipt.json','events.jsonl'):
        item = directory / name
        check(not item.is_symlink() and (not item.exists() or item.is_file()), 'Unsafe capture file')
    source = dict(kind='local-supervised', session=directory.name)
    try:
        rows = ledger.read_run(directory)
        return [dict(source=source, **row) for row in rows] or [dict(source=source, reasons=['empty run'])]
    except ledger.Excluded as error:
        reason = str(error)
    except (OSError, ValueError, RecursionError):
        reason = 'unreadable or invalid run'
    return [dict(source=source, reasons=[reason])]


def sources(root):
    if (root / 'inbox').exists() or (root / 'inbox').is_symlink():
        yield from batches(root / 'inbox')
    sessions = root / 'sessions'
    check(not sessions.is_symlink(), 'Unsafe sessions path')
    if sessions.exists():
        for directory in sorted(sessions.iterdir()):
            yield local_batch(directory)


def publish(path, rows, directory_fd):
    # One replacement for the entire batch. A failed write leaves the prior snapshot intact.
    data = ledger.checkpoint(rows)
    temp = tempfile.NamedTemporaryFile(dir=path.parent, mode='w', delete=False)
    try:
        with temp:
            temp.write(data)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp.name, path)
    except BaseException:
        Path(temp.name).unlink(missing_ok=True)
        raise
    os.fsync(directory_fd)


def initialize(root, path, fd):
    marker = root / '.initialized'
    check(not marker.is_symlink() and not marker.exists(), 'Already initialized. Restore a verified backup if missing.')
    if path.exists():
        ledger.load(path)  # adopt an existing verified #87 ledger without replacing it
    else:
        check(not (root / 'sessions').exists(), 'Prior sessions found. Restore the ledger before continuing.')
        publish(path, [], fd)
    with marker.open('xb') as handle:
        handle.write(b'private-cycle-v1\n')
        handle.flush()
        os.fsync(handle.fileno())
    os.fsync(fd)
    return dict(initialized=True)


def progress(rows):
    eligible, excluded = ledger.classify(rows)
    report = {}
    for trainer in ('Reina', 'Kaede'):
        own = [r for r in eligible if r['trainer'] == trainer]
        known = [r for r in own if r['observation'].get('rosterFingerprint')]
        groups = Counter((r['teamHash'], r['observation']['rosterFingerprint']) for r in known)
        report[trainer] = dict(eligibleRooms=len(own), fingerprintedRooms=len(known),
                               versions=len({r['teamHash'] for r in own}), matchups=len(groups),
                               largestMatchup=max(groups.values(), default=0),
                               outcomes=Counter(r['outcome'] for r in own))
    return dict(trainers=report, sources=len({ledger.encode(r['source']) for r in rows}),
                diagnosticRecords=len(excluded), reasons=Counter(k for r in excluded for k in r['reasons']))


def inspect(rows, args, root):
    sheet = root / args.sheet
    check(sheet.parent == root and not sheet.is_symlink() and sheet.is_file()
          and sheet.suffix == '.txt', 'expected public sheet directly in private directory')
    history = [r for r in project(rows) if r['trainer'] == args.trainer]
    payload = dict(trainer=args.trainer, side=args.side, seed=args.seed, profile=getattr(args,'profile','current'),
                   paste=sheet.read_text(), history=history)
    result = subprocess.run(['node', str(HERE / 'shadow.mjs')], input=json.dumps(payload),
                            text=True, capture_output=True, timeout=60, check=False)
    check(result.returncode == 0, 'native preview unavailable, check pinned engine')
    return json.loads(result.stdout)


def run(args):
    root = private_root(args.root)
    path = root / 'ledger.json'
    syncing = args.command in ('sync', 'init', 'launch')
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(fd, (fcntl.LOCK_EX if syncing else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        check(not path.is_symlink(), 'unsafe checkpoint')
        if path.exists():
            check(path.is_file() and not path.stat().st_mode & 0o077, 'require private checkpoint (0600)')
        if args.command == 'init':
            return initialize(root, path, fd)
        check(path.is_file(), 'Missing ledger. Restore a verified backup. Use init only for first setup.')
        marker = root / '.initialized'
        check(not marker.is_symlink() and marker.is_file() and marker.read_bytes() == b'private-cycle-v1\n',
              'Run init once to adopt a verified pre-existing checkpoint.')
        rows = ledger.load(path)
        if not syncing:
            return progress(rows) if args.command == 'status' else inspect(rows, args, root)
        before = len(rows)
        previous = len(ledger.classify(rows)[0])
        unique = {ledger.encode(r): r for r in rows}
        scanned = 0
        for batch in sources(root):
            scanned += 1
            for row in batch:
                unique[ledger.encode(row)] = row
        rows = list(unique.values())
        report = progress(rows)
        if len(rows) != before:
            publish(path, rows, fd)
        if args.command == 'launch':
            directory, code = laptop.start(root, fd, rows, args, ledger, project, check)
            batch = local_batch(directory)
            for row in batch:
                unique[ledger.encode(row)] = row
            rows = list(unique.values())
            publish(path, rows, fd)
            check(code == 0 and all('room' in row for row in batch),
                  'Session unverified. Confirm owner pause and dashboard, then inspect status. No automatic restart.')
            report = progress(rows)
            report['completedSessionRooms'] = len(batch)
            report['sessionShadow'] = laptop.shadow_counts(directory)
        return dict(report, scanned=scanned, addedRecords=len(rows)-before,
                    eligibleDelta=len(ledger.classify(rows)[0])-previous)
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('init')
    commands.add_parser('sync')
    commands.add_parser('status')
    launch = commands.add_parser('launch')
    launch.add_argument('trainer',choices=['Reina','Kaede'])
    launch.add_argument('--mode',choices=['single-set','consecutive','consecutive-30'],required=True)
    launch.add_argument('--profile',choices=['current','antimeta'],default='current')
    shadow = commands.add_parser('shadow')
    shadow.add_argument('trainer', choices=['Reina', 'Kaede'])
    shadow.add_argument('sheet')
    shadow.add_argument('--profile',choices=['current','antimeta'],default='current')
    shadow.add_argument('--side', choices=['p1', 'p2'], default='p1')
    shadow.add_argument('--seed', type=int, default=1)
    args = parser.parse_args()
    if os.environ.get('GITHUB_ACTIONS') or os.environ.get('CI'):
        raise SystemExit('Private CLI disabled on CI')
    try:
        print(ledger.encode(run(args)))
    except (EOFError, KeyboardInterrupt, Warning):
        raise SystemExit('Interrupted. Verify owner pause and outstanding games. Recover with sync only.')
    except WorkflowError as error:
        raise SystemExit(str(error))
    except BlockingIOError:
        raise SystemExit('Private ledger busy. Retry later.')
    except ledger.Excluded:
        raise SystemExit('Invalid checkpoint or source IDs. Verify inputs and restore a verified backup if needed.')
    except (OSError, ValueError, TypeError, KeyError, RecursionError, subprocess.SubprocessError):
        raise SystemExit('Private workflow stopped. Check paths, permissions, integrity and engine setup.')


if __name__ == '__main__':
    main()
