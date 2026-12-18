"""Exercise the private projection against the existing synthetic supervised fixture."""
import unittest
from memory import snapshot
import test_opponent_memory as fixtures


class Projection(unittest.TestCase):
    def setUp(self):
        self.run = fixtures.Memory()
        self.run.setUp()
        self.addCleanup(self.run.doCleanups)

    def test_private_projection(self):
        self.run.ingest()
        self.run.ingest(2)
        self.assertEqual(snapshot(self.run.path), [
            dict(trainer='Reina', teamHash=fixtures.HASH, fingerprint=fixtures.KEY,
                 own=['Heatran', 'Rillaboom'], foe=['Dondozo', 'Tatsugiri-Droopy'], outcome='win')])
        self.run.terminal['outcome'] = 'loss'
        self.run.ingest(3)
        self.assertEqual(snapshot(self.run.path), [])

    def test_no_inference_from_leads_or_partial_history(self):
        self.run.obs['truncated'] = True
        self.run.ingest()
        self.assertEqual(snapshot(self.run.path), [])
        del self.run.obs['rosterFingerprint']
        self.run.obs['truncated'] = False
        self.run.rows[0]['room'] = self.run.terminal['room'] = fixtures.ROOM+'2'
        self.run.ingest(2)
        self.assertEqual(snapshot(self.run.path), [])
