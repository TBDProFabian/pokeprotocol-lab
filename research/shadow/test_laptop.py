"""The launch subprocess is replaced with an isolated synthetic socket fixture."""
import contextlib
import io
import json
import os
import subprocess
import unittest
from unittest.mock import patch

import cycle
import laptop
import test_cycle


class Laptop(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        test_cycle.Cycle.setUpClass()

    def setUp(self):
        self.fixture=test_cycle.Cycle('test_sessions_restart_shadow_and_conflict')
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)

    def session(self,trainer,mode,repeated=False):
        f=self.fixture
        for i in range(1,9):
            f.receipt(i,trainer,alternate=i>4,outcome='loss' if i<=4 else 'win')
        if repeated:
            dest=f.receipt(9,trainer)
            log=dest/'events.jsonl'
            log.write_text(log.read_text().replace('regmdots-19','regmdots-700'))
        args=f.command('launch',trainer)
        args.mode=mode
        popen=subprocess.Popen
        def offline(argv,**kw):
            self.assertEqual(argv,['node','scripts/arena_supervised_trial.ts'])
            self.assertNotIn('ARENA_BOT_TOKEN',kw['env'])
            self.assertNotIn('ARENA_RUN_CLIENT',kw['env'])
            return popen(['node',str(cycle.HERE/'mock-session.mjs')],**kw)
        output=io.StringIO()
        with patch.object(laptop,'preflight',return_value='a'*40), \
             patch.object(laptop.getpass,'getpass',return_value='pka_synthetic'), \
             patch('builtins.input',return_value=f'PAUSED {trainer} {mode}'), \
             patch.object(subprocess,'Popen',side_effect=offline),contextlib.redirect_stdout(output):
            report=cycle.run(args)
        self.assertEqual(report['completedSessionRooms'],1)
        self.assertEqual(report['sessionShadow']['recommended'],1)
        self.assertEqual(report['trainers'][trainer]['eligibleRooms'],8 if repeated else 9)
        self.assertIn('READY PAUSED',output.getvalue())
        self.assertIn('Pause now',output.getvalue())
        self.assertNotIn('team ',output.getvalue())
        directory,=(f.root/'sessions').iterdir()
        self.assertEqual({x.name for x in directory.iterdir()},{'receipt.json','events.jsonl','shadow.jsonl'})
        meta,preview=map(json.loads,(directory/'shadow.jsonl').read_text().splitlines())
        self.assertEqual(meta['historyRooms'],9 if repeated else 8)
        self.assertEqual(preview['matchingRooms'],8)
        self.assertEqual(preview['side'],'p1' if trainer=='Reina' else 'p2')
        self.assertEqual(preview['reason'],'recommended')
        self.assertNotEqual(preview['baseline'],preview['proposal'])
        events=list(map(json.loads,(directory/'events.jsonl').read_text().splitlines()))
        sent=[x['choice'] for x in events if x.get('event')=='decision']
        self.assertEqual(sent[0],preview['baseline'])
        self.assertNotIn(preview['proposal'],sent)
        self.assertTrue(events[-1]['ownerPauseAndDrain'])
        self.assertNotIn('proposal',str(events))
        for private in ('PrivateOpponent','NeverCapture','pka_synthetic','|request|'):
            self.assertNotIn(private,output.getvalue()+f.path.read_text()+''.join(x.read_text() for x in directory.iterdir()))
        row,=cycle.local_batch(directory)
        self.assertEqual(row['source'],dict(kind='local-supervised',session=directory.name))
        self.assertEqual(row['observation']['rosterFingerprint'],preview['rosterFingerprint'])
        self.assertEqual(f.sync()['addedRecords'],0)
        # Simulate recovery from the pre-session checkpoint after receipt publication.
        original=f.path.read_bytes()
        history=[r for r in cycle.ledger.load(f.path) if r['source']!=row['source']]
        f.path.write_text(cycle.ledger.checkpoint(history))
        self.assertEqual(f.sync()['eligibleDelta'],-1 if repeated else 1)
        self.assertEqual(f.path.read_bytes(),original)

    def test_reina(self):
        self.session('Reina','single-set')

    def test_current_room_cannot_teach_itself(self):
        self.session('Reina','single-set',repeated=True)

    def test_kaede(self):
        self.session('Kaede','consecutive')

    def test_incomplete_and_missing_ledger(self):
        f=self.fixture
        directory=f.root/'sessions'/('a'*32)
        directory.mkdir(parents=True)
        (directory/'events.jsonl').write_text('{}\n')
        self.assertEqual(f.sync()['reasons'],{'missing receipt':1})
        f.path.rename(f.root/'old')
        with patch.object(laptop,'start') as start,self.assertRaises(cycle.WorkflowError):
            cycle.run(f.command('launch'))
        start.assert_not_called()

    def test_refuse_ci(self):
        with patch.dict(os.environ,{'CI':'true'}),self.assertRaises(cycle.WorkflowError):
            laptop.preflight(cycle.check)
