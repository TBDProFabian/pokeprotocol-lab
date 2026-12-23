import json
import tempfile
import unittest
from pathlib import Path
import interrupted_audit as audit

L = audit.L


class Audit(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root/'ledger.json').write_text(L.checkpoint([]))
        self.meta = dict(at='2026-12-22T12:00:00.000Z', name='Zhu Li ZhuLChimera',
                         hash='a'*64, profile='current', fixture='chimera-control', mode='consecutive-30')
        self.receipt = dict(scope=L.SCOPE, attempts=1, terminalCount=1, mode='consecutive-30',
                            reason='protocol failure', ownerPauseAndDrain=False)
        leads = {s: [dict(position=i, species=name) for i, name in enumerate(('Rillaboom','Dondozo'))]
                 for s in ('p1','p2')}
        events = [dict(p, side=s, turn=0, event='switch') for s in leads for p in leads[s]]
        events.append(dict(events[0], event='move', turn=1, move='protect'))
        self.obs = dict(schema='pokeprotocol.public-battle-observation.v1', ownSide='p1',
                        previewObserved=True, truncated=False, turns=1, openings=leads, events=events,
                        rosterFingerprint='ots-v1:'+'f'*64)
        base = dict(self.meta, room='battle-'+L.FORMAT+'-123', attempt=1)
        self.rows = [dict(base, event='decision', submission='sent-locally', choice='team 1234',
                          rqid=1, serverAcknowledgement='unknown'),
                     dict(base, event='terminal', observation=self.obs, outcome='win'),
                     dict(self.meta, event='adapter-failure')]

    def write(self, n=1):
        folder = self.root/'sessions'/str(n).zfill(32)
        folder.mkdir(parents=True, exist_ok=True)
        (folder/'receipt.json').write_text(json.dumps(self.receipt))
        (folder/'events.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in
                                           self.rows+[dict(self.meta, **self.receipt)]))
        return folder

    def test_no_writes(self):
        folder = self.write()
        with self.assertRaises(L.Excluded):
            L.read_run(folder)
        before = {p:p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        result = audit.report(self.root)
        self.assertEqual(result['counts']['KaedeReviewOnly_win'], 1)
        self.assertEqual(result['trainingAdded'], 0)
        self.assertEqual(before, {p:p.read_bytes() for p in self.root.rglob('*') if p.is_file()})

    def test_duplicate(self):
        self.write()
        self.write(2)
        self.assertEqual(audit.report(self.root)['counts']['overlapRooms'], 1)

    def test_incomplete(self):
        self.obs['truncated'] = True
        self.write()
        self.assertNotIn('KaedeReviewOnly_win', audit.report(self.root)['counts'])

    def test_reconnect(self):
        self.receipt['attempts'] = 2
        self.write()
        self.assertEqual(audit.report(self.root)['counts'], {'unreviewedSessions':1})

    def test_late_terminal(self):
        self.rows.reverse()
        self.write()
        self.assertEqual(audit.report(self.root)['counts'], {'unreviewedSessions':1})

    def test_busy(self):
        with audit.open_directory(self.root) as fd:
            audit.fcntl.flock(fd, audit.fcntl.LOCK_EX)
            with self.assertRaises(BlockingIOError):
                audit.report(self.root)
