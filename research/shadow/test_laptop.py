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


class CapturePrivacy(unittest.TestCase):
    def test_failure_fields(self):
        subprocess.run(['node', '--input-type=module', '-e', """
import assert from 'node:assert/strict';
import {captureEvent} from './research/shadow/capture.mjs';
const event='adapter-failure';
const base={event,attempt:1,publicState:'private',message:'private',stack:'private'};
const failure=captureEvent({...base,errorType:'AssertionError',publicState:{
 visible:['private'],unsupportedEffects:['server-error','-transform','private','-transform',null]}});
assert.deepEqual(JSON.parse(JSON.stringify(failure)),{event,attempt:1,errorType:'AssertionError',issueCodes:['-transform','server-error','unknown']});
const good=captureEvent({...base,errorType:'AssertionError',assertion:'Active position not confirmed',location:'arena_state_adapter.ts:42:1'});
assert.deepEqual(JSON.parse(JSON.stringify(good)),{event,attempt:1,errorType:'AssertionError',assertion:'Active position not confirmed',location:'arena_state_adapter.ts:42:1'});
for(const location of ['/private/actions.ts:1:2','actions.ts:1:2 private','other.ts:1:2','actions.ts:1234567:1',null]){
 const bad=captureEvent({...base,location,errorType:'private',assertion:'private'});
 assert.deepEqual(JSON.parse(JSON.stringify(bad)),{event,attempt:1,errorType:'unknown'});
}
assert.deepEqual(captureEvent({event:'decision',choice:'team 1234',publicState:'private'}),{event:'decision',choice:'team 1234'});
"""], check=True, cwd=os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')))


class Laptop(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        test_cycle.Cycle.setUpClass()

    def setUp(self):
        self.fixture=test_cycle.Cycle('test_sessions_restart_shadow_and_conflict')
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)

    def session(self,trainer,mode,repeated=False,profile='current'):
        f=self.fixture
        for i in range(1,9):
            f.receipt(i,trainer,alternate=i>4,outcome='loss' if i<=4 else 'win')
        if repeated:
            dest=f.receipt(9,trainer)
            log=dest/'events.jsonl'
            log.write_text(log.read_text().replace('regmdots-19','regmdots-700'))
        args=f.command('launch',trainer)
        args.mode=mode
        args.profile=profile
        popen=subprocess.Popen
        def offline(argv,**kw):
            self.assertEqual(argv,['node','scripts/arena_supervised_trial.ts'])
            self.assertNotIn('ARENA_BOT_TOKEN',kw['env'])
            self.assertNotIn('ARENA_RUN_CLIENT',kw['env'])
            self.assertEqual(kw['env']['ARENA_TEAM_PROFILE'],profile)
            return popen(['node',str(cycle.HERE/'mock-session.mjs')],**kw)
        output=io.StringIO()
        confirmation=f'PAUSED {trainer} {mode}' if profile=='current' else f'PAUSED {trainer} {profile} {mode}'
        with patch.object(laptop,'preflight',return_value='a'*40), \
             patch.object(laptop.getpass,'getpass',return_value='pka_synthetic'), \
             patch('builtins.input',return_value=confirmation), \
             patch.object(subprocess,'Popen',side_effect=offline),contextlib.redirect_stdout(output):
            report=cycle.run(args)
        self.assertEqual(report['completedSessionRooms'],1)
        self.assertEqual(report['sessionShadow']['recommended'],1 if profile=='current' else 0)
        if profile=='antimeta':
            self.assertEqual(report['sessionShadow']['unchanged'],1)
            self.assertEqual(report['trainers'][trainer]['versions'],2)
        self.assertEqual(report['trainers'][trainer]['eligibleRooms'],8 if repeated else 9)
        self.assertIn('READY PAUSED',output.getvalue())
        self.assertIn('Pause now',output.getvalue())
        self.assertNotIn('team ',output.getvalue())
        directory,=(f.root/'sessions').iterdir()
        self.assertEqual({x.name for x in directory.iterdir()},{'receipt.json','events.jsonl','shadow.jsonl'})
        meta,preview=map(json.loads,(directory/'shadow.jsonl').read_text().splitlines())
        self.assertEqual(meta['historyRooms'],9 if repeated else 8)
        self.assertEqual(preview['matchingRooms'],8 if profile=='current' else 0)
        self.assertEqual(preview['side'],'p1' if trainer=='Reina' else 'p2')
        if profile=='current':
            self.assertEqual(preview['reason'],'recommended')
            self.assertNotEqual(preview['baseline'],preview['proposal'])
        else:
            self.assertEqual(preview['reason'],'unmatched-team-version')
            self.assertEqual(preview['otherVersionRooms'],8)
            self.assertEqual(preview['baseline'],preview['proposal'])
        events=list(map(json.loads,(directory/'events.jsonl').read_text().splitlines()))
        sent=[x['choice'] for x in events if x.get('event')=='decision']
        self.assertEqual(sent[0],preview['baseline'])
        if profile=='current':
            self.assertNotIn(preview['proposal'],sent)
        self.assertEqual(events[-1]['mode'],mode)
        self.assertTrue(events[-1]['ownerPauseAndDrain'])
        self.assertNotIn('proposal',str(events))
        for private in ('PrivateOpponent','NeverCapture','pka_synthetic','|request|'):
            self.assertNotIn(private,output.getvalue()+f.path.read_text()+''.join(x.read_text() for x in directory.iterdir()))
        row,=cycle.local_batch(directory)
        self.assertEqual(row['source'],dict(kind='local-supervised',session=directory.name))
        self.assertEqual(row['observation']['rosterFingerprint'],preview['rosterFingerprint'])
        if profile=='antimeta':
            self.assertEqual(row['fixture'],'commander-20261221-antimeta')
            self.assertNotEqual(row['teamHash'],f.teams[trainer]['teamHash'])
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

    def test_reina_antimeta_version_isolation(self):
        self.session('Reina','single-set',profile='antimeta')

    def test_kaede_rejects_antimeta_profile_before_authentication(self):
        f=self.fixture
        args=f.command('launch','Kaede')
        args.mode='single-set'
        args.profile='antimeta'
        with patch.object(laptop,'preflight') as preflight, self.assertRaises(cycle.WorkflowError):
            cycle.run(args)
        preflight.assert_not_called()

    def test_kaede(self):
        self.session('Kaede','consecutive')

    def test_kaede_long_session(self):
        self.session('Kaede','consecutive-30')

    def test_reina_long_session(self):
        self.session('Reina','consecutive-30',profile='antimeta')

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
