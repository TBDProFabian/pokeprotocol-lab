"""Private owner-operated transport boundary. Never invoked by sync or recovery."""
import getpass
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import uuid
import warnings

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
LAB = REPO / 'champions-lab'
NAMES = {'Reina': 'Zhu Li', 'Kaede': 'Zhu Li ZhuLChimera'}
ALERTS = {
    'SUPERVISED_READY_PAUSED': 'READY PAUSED. Stay present. Single set: pause at first battle. Consecutive: pause to end.',
    'STOP_NEW_WORK_REQUESTED': 'Pause now. Stay until the entire set drains.',
    'OPERATOR_PAUSE_NOW': 'Pause now. Check the dashboard for outstanding games.',
    'TRIAL_STOPPED': 'Stopped without verified drain. Check owner pause and outstanding games now.',
    'protocol-failure': 'Protocol failure. Pause now and check for outstanding games.',
    'SHADOW_ERROR': 'Preview diagnostics unavailable. Continue supervision and verify the receipt after drain.',
    'CAPTURE_ERROR': 'Capture failure. Pause now and supervise through drain.',
}


def shadow_counts(directory):
    # Diagnostics are separate from receipt eligibility. Never echo arbitrary sidecar text.
    counts = dict(previews=0, recommended=0, unchanged=0, unavailable=0)
    try:
        with (directory/'shadow.jsonl').open() as stream:
            next(stream)
            for line in stream:
                row = json.loads(line)
                counts['previews'] += 1
                if not row.get('proposal'):
                    counts['unavailable'] += 1
                elif row['proposal'] == row['baseline']:
                    counts['unchanged'] += 1
                else:
                    counts['recommended'] += 1
        return counts
    except (OSError, ValueError, KeyError, AttributeError, StopIteration):
        return None


def git_head(directory):
    return subprocess.check_output(['git','rev-parse','HEAD'], cwd=directory,
                                   text=True, stderr=subprocess.DEVNULL).strip()


def preflight(check):
    check(not os.environ.get('CI') and not os.environ.get('GITHUB_ACTIONS'), 'Local supervision only')
    check(sys.stdin.isatty() and sys.stdout.isatty(), 'Use a private interactive terminal')
    check(subprocess.check_output(['node','-v']).startswith(b'v24.'), 'Node 24 required')
    for source, target in [('supervised-trial.ts','arena_supervised_trial.ts'),
                           ('live-client.ts','arena_live_client.ts'),
                           ('state-adapter.ts','arena_state_adapter.ts'), ('owner-state.mjs','owner-state.mjs')]:
        check((REPO/'arena'/source).read_bytes() == (LAB/'scripts'/target).read_bytes(), 'Restage the runner')
    check(json.loads((LAB/'node_modules/ws/package.json').read_text())['version']=='8.18.3', 'Check ws pin')
    contract=json.loads((REPO/'data/md/migration-contract.json').read_text())
    for key, directory in [('lab',LAB),('showdown',LAB/'vendor/pokemon-showdown'),('calc',LAB/'vendor/damage-calc')]:
        check(git_head(directory)==contract['engine'][key], 'Engine revision mismatch')
    check((LAB/'data/dex.json').read_bytes()==(REPO/contract['dex']).read_bytes(), 'Dex mismatch')
    for stage in ('database','compile','regression','changes','battle'):
        gate=json.loads((REPO/'reports/md'/('gate-'+stage+'.json')).read_text())
        check(gate.get('passed') is True and gate.get('format')==contract['format'], 'Missing pinned offline checks')
    return git_head(REPO)


def start(root, fd, rows, args, ledger, project, check):
    profile = getattr(args,'profile','current')
    check(profile=='current' or (profile=='antimeta' and args.trainer=='Reina'), 'Unsupported trainer/profile')
    revision = preflight(check)
    eligible, _ = ledger.classify(rows)
    history = []
    for row in eligible:
        if row['trainer']==args.trainer:
            history.extend(dict(item, room=row['room']) for item in project([row]))
    frozen = hashlib.sha256(ledger.checkpoint(rows).encode()).hexdigest()
    if args.mode == 'consecutive-30':
        print('30 minutes from readiness, then up to 10 minutes to drain. Stay present and pause on request.')
    prompt = f'PAUSED {args.trainer} {args.mode}' if profile=='current' else f'PAUSED {args.trainer} {profile} {args.mode}'
    print(f'Verify owner pause, no games, no other client, selected OTS roster ({profile}) and continuous supervision.')
    check(input(f'Type {prompt} to authorize this session: ') == prompt, 'No authorization')
    with warnings.catch_warnings():
        warnings.simplefilter('error',getpass.GetPassWarning)
        token=getpass.getpass('Local Arena token (hidden): ')
    check(token.startswith('pka_') and not any(c.isspace() for c in token), 'Invalid credential format')
    sessions=root/'sessions'
    sessions.mkdir(mode=0o700,exist_ok=True)
    check(not sessions.is_symlink() and sessions.is_dir(), 'Unsafe session path')
    directory=sessions/uuid.uuid4().hex
    directory.mkdir(mode=0o700)
    parent=os.open(sessions,os.O_DIRECTORY | os.O_RDONLY)
    try:
        os.fsync(parent)
        os.fsync(fd)
    finally:
        os.close(parent)
    env=dict(PATH=os.environ['PATH'], ARENA_RUN_TRIAL='true', ARENA_SUPERVISED='true',
             ARENA_OWNER_PAUSED='true', ARENA_PRIVATE_SESSION=str(directory),
             ARENA_TEAM_PROFILE=profile, ARENA_TRIAL_MODE=args.mode,
             ARENA_BOT_NAME=NAMES[args.trainer])
    data=json.dumps(dict(token=token,history=history,checkpoint=frozen,revision=revision))
    # Keep the lock in the runner too if the parent exits unexpectedly.
    with subprocess.Popen(['node','scripts/arena_supervised_trial.ts'],cwd=LAB,env=env,
                          pass_fds=(fd,),stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL,text=True) as proc:
        proc.stdin.write(data)
        proc.stdin.close()
        del data, token
        for line in proc.stdout:
            notice=ALERTS.get(line.strip())
            if notice:
                print(notice, flush=True)
        return directory, proc.wait()
