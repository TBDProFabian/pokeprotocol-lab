"""Only generated supervised fixtures in owner-only temporary directories."""
from argparse import Namespace
import json
import multiprocessing
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import cycle
import test_opponent_memory as fixtures


def restart(args, queue):
    queue.put(cycle.run(args))


class Cycle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.teams = json.loads(subprocess.check_output(['node', cycle.HERE / 'native-fixture.mjs']))

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.inbox = self.root / 'inbox'
        self.inbox.mkdir()
        self.path = self.root / 'ledger.json'
        cycle.run(self.command('init'))
        for name, team in self.teams.items():
            shutil.copyfile(cycle.HERE.parents[1] / 'arena' / (team['file']+'.txt'), self.root/(name+'.txt'))

    def command(self, command, trainer='Reina'):
        return Namespace(root=self.root, command=command, trainer=trainer,
                         sheet=trainer+'.txt', seed=1, side='p1')

    def sync(self):
        return cycle.run(self.command('sync'))

    def receipt(self, number, trainer='Reina', alternate=False, outcome='loss',
                offset=0, version=None, interrupted=False):
        # Reuse the v1 synthetic writer shape. Scripted outcomes exercise thresholds,
        # and do not claim any native or observed win for a proposed action.
        f = fixtures.Memory()
        f.setUp()
        self.addCleanup(f.doCleanups)
        t = self.teams[trainer]
        f.meta['hash'] = version or t['teamHash']
        if trainer == 'Kaede':
            f.meta.update(name='Zhu Li ZhuLChimera', fixture='chimera-control')
        f.rows[0]['room'] = f.terminal['room'] = fixtures.ROOM+str(number+offset)
        f.terminal['outcome'] = outcome
        f.obs['rosterFingerprint'] = t['key']
        own = t['own']
        for i, species in enumerate([own[0], own[2 if alternate else 1], *t['opposing']]):
            f.obs['events'][i]['species'] = species
            f.obs['openings']['p1' if i < 2 else 'p2'][i%2]['species'] = species
        f.obs['events'] = f.obs['events'][:4]+[dict(f.obs['events'][0], turn=1,event='move',move='protect')]
        f.receipt['ownerPauseAndDrain'] = not interrupted
        f.write()
        dest = self.inbox / str(number) / str(1000+number)
        dest.mkdir(parents=True)
        for file in ['receipt.json','events.jsonl']:
            shutil.copyfile(f.root/file, dest/file)
        return dest

    def inspect(self, trainer, reason, expected=None):
        prior = self.path.read_bytes(), self.path.stat().st_mtime_ns
        report = cycle.run(self.command('shadow', trainer))
        self.assertEqual(report['reason'], reason)
        self.assertEqual(prior, (self.path.read_bytes(), self.path.stat().st_mtime_ns))
        if reason == 'incomplete-ots':
            self.assertIsNone(report['baseline'])
            self.assertIsNone(report['proposal'])
        else:
            self.assertEqual(report['baseline'], expected or self.teams[trainer]['baseline'])
            self.assertEqual(sorted(report['baseline']), sorted(report['proposal']))
            self.assertEqual(report['proposal'] != report['baseline'], reason == 'recommended')
        return report

    def test_sessions_restart_shadow_and_conflict(self):
        self.receipt(1, outcome='win' if self.teams['Reina']['winner']=='p1' else 'loss')
        for i in range(2,5):
            self.receipt(i)
        self.assertEqual(self.sync()['eligibleDelta'], 4)
        self.inspect('Reina', 'insufficient-rooms')
        self.inspect('Kaede', 'unseen-roster')
        for i in range(5,9):
            self.receipt(i)
        self.sync()
        self.inspect('Reina', 'insufficient-alternative-lead')
        for i in range(9,13):
            self.receipt(i, alternate=True, outcome='win')
        prior = self.sync()
        self.assertEqual(prior['eligibleDelta'],4)
        snapshot = self.path.read_bytes()
        self.assertEqual(self.sync()['addedRecords'],0)
        self.assertEqual(snapshot, self.path.read_bytes())
        self.assertNotIn(b'PrivateChoice',snapshot)
        self.inbox.rename(self.root/'archive')
        self.inbox.mkdir()
        ctx = multiprocessing.get_context('spawn')
        queue = ctx.Queue()
        child = ctx.Process(target=restart, args=(self.command('shadow'),queue))
        child.start()
        child.join(60)
        self.assertEqual(child.exitcode,0)
        self.assertEqual(queue.get(timeout=2),self.inspect('Reina','recommended'))
        self.receipt(19, alternate=True, outcome='win', offset=-10)
        self.assertEqual(self.sync()['eligibleDelta'],0)
        self.receipt(20, alternate=True, offset=-11)
        self.receipt(21, alternate=True, offset=-11)
        conflict = self.sync()
        self.assertEqual(conflict['eligibleDelta'],-2)
        self.assertEqual(conflict['reasons']['conflicting room'],5)
        self.inspect('Reina','insufficient-alternative-lead')

    def test_version_and_trainer_isolation(self):
        shutil.copyfile(self.root/'Kaede.txt',self.root/'Reina.txt')
        self.sync()
        blank = cycle.run(self.command('shadow','Reina'))
        self.assertEqual(blank['baseline'], blank['proposal'])
        for i in range(1,9):
            self.receipt(i,'Kaede',alternate=i>4,outcome='win' if i>4 else 'loss',version='b'*64)
        self.sync()
        self.inspect('Kaede','unmatched-team-version')
        for i in range(9,17):
            self.receipt(i,'Kaede',alternate=i>12,outcome='win' if i>12 else 'loss')
        self.sync()
        info = self.inspect('Kaede','recommended')
        self.assertEqual((info['matchingRooms'], info['otherVersionRooms']), (8,8))
        self.inspect('Reina','unseen-roster',blank['baseline'])
        (self.root/'Kaede.txt').write_text('Dondozo\n- Protect\n')
        self.inspect('Kaede','incomplete-ots')

    def test_partial_and_corruption(self):
        self.receipt(1,interrupted=True)
        dest=self.receipt(2)
        (dest/'receipt.json').rename(dest/'pending')
        report=self.sync()
        self.assertEqual(report['reasons'],{'unclean receipt':1,'missing receipt':1})
        self.assertEqual(report['eligibleDelta'],0)
        self.assertEqual(self.path.stat().st_mode & 0o777,0o600)
        self.path.write_bytes(self.path.read_bytes().replace(b'unclean',b'changed'))
        corrupt=self.path.read_bytes()
        for command in ['status','sync','shadow']:
            with self.assertRaises(cycle.ledger.Excluded):
                cycle.run(self.command(command))
        self.assertEqual(corrupt,self.path.read_bytes())

    def test_lock_and_interrupted_replace(self):
        self.receipt(1)
        self.sync()
        before=self.path.read_bytes()
        self.receipt(2)
        fd=os.open(self.root,os.O_RDONLY)
        try:
            cycle.fcntl.flock(fd,cycle.fcntl.LOCK_EX)
            with self.assertRaises(BlockingIOError):
                self.sync()
        finally:
            os.close(fd)
        files=set(self.root.iterdir())
        with patch.object(cycle.os,'replace',side_effect=OSError):
            with self.assertRaises(OSError):
                self.sync()
        self.assertEqual(set(self.root.iterdir()),files)
        self.assertEqual(self.path.read_bytes(),before)
        self.assertEqual(self.sync()['eligibleDelta'],1)

    def test_missing_established_checkpoint(self):
        self.receipt(1)
        self.sync()
        self.inbox.rename(self.root/'archive')
        self.inbox.mkdir()
        backup=self.root/'backup'
        self.path.rename(backup)
        for command in ('sync','status','shadow','init'):
            with self.assertRaises(cycle.WorkflowError):
                cycle.run(self.command(command))
            self.assertFalse(self.path.exists())
        backup.rename(self.path)
        self.assertEqual(self.sync()['trainers']['Reina']['eligibleRooms'],1)

    def test_unsafe_storage(self):
        before=self.path.read_bytes()
        self.root.chmod(0o755)
        with self.assertRaises(ValueError):
            self.sync()
        self.root.chmod(0o700)
        (self.root/'.git').write_text('gitdir: elsewhere')
        with self.assertRaises(ValueError):
            self.sync()
        self.assertEqual(self.path.read_bytes(),before)
