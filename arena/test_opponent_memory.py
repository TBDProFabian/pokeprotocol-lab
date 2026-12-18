import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import opponent_memory as m

KEY = 'ots-v1:'+'a'*64
HASH = 'b'*64
ROOM = 'battle-'+m.FORMAT+'-1'


class Memory(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.path = self.root/'ledger'
        self.meta = dict(at='2026-12-17T00:00:00.000Z', name='Zhu Li', profile='current',
                         fixture='commander-20261217', hash=HASH, mode='single-set')
        self.receipt = dict(terminalCount=1, ownerPauseAndDrain=True, attempts=1, reason=m.CLEAN,
                            mode='single-set', scope=m.SCOPE)
        openings = {side:[dict(position=i, species=s) for i,s in enumerate(pair)] for side,pair in
                    [('p1',['Rillaboom','Heatran']),('p2',['Dondozo','Tatsugiri-Droopy'])]}
        events = [dict(side=k, turn=0, event='switch', **x) for k,v in openings.items() for x in v]
        events += [dict(side='p2', turn=0, event='commander', **openings['p2'][1]) for _ in range(2)]
        events.append(dict(side='p2', turn=1, event='move', move='protect', **openings['p2'][0]))
        self.obs = dict(schema='pokeprotocol.public-battle-observation.v1', ownSide='p1', previewObserved=True,
                        truncated=False, turns=1, openings=openings, events=events, rosterFingerprint=KEY)
        self.terminal = dict(event='terminal', attempt=1, room=ROOM, outcome='win', observation=self.obs)
        self.rows = [dict(event='decision', submission='sent-locally', serverAcknowledgement='unknown',
                          choice='PrivateChoice', room=ROOM, rqid=1, attempt=1), self.terminal,
                     dict(event='connection-end', attempt=1, reason=m.CLEAN), self.receipt]
        self.log = self.root/'events.jsonl'

    def write(self):
        (self.root/'receipt.json').write_text(json.dumps(self.receipt))
        self.log.write_text(''.join(json.dumps({**self.meta, **row})+'\n' for row in self.rows))

    def ingest(self, n=1):
        self.write()
        return m.update(self.path, self.root, str(n), str(n+10))

    def check_excluded(self):
        good, bad = m.classify(m.inventory(self.root,'1','2'))
        self.assertFalse(good)
        self.assertTrue(bad[0]['reasons'])

    def test_complete(self):
        records = self.ingest()
        result = m.query(records, KEY, 'Reina', HASH)
        self.assertEqual(result, dict(samples=1, outcomes={'win':1}, openings={'Dondozo + Tatsugiri-Droopy':1},
                         moves={'Dondozo / protect':1}, commanderSignals=2, roomsWithSignal=1))
        self.assertNotIn('Private', self.path.read_text())
        self.assertEqual(m.query(records,'ots-v1:'+'0'*64,'Reina',HASH)['samples'],0)
        with self.assertRaises(m.Excluded):
            m.query(records,KEY)

    def test_battle_generated_struggle(self):
        self.obs['events'][-1]['move'] = 'struggle'
        rows = self.ingest()
        self.assertEqual(len(m.classify(rows)[0]), 1)
        self.assertEqual(m.query(rows, KEY, 'Reina', HASH)['moves'], {'Dondozo / struggle': 1})

    def test_duplicates(self):
        self.rows.insert(1,self.terminal)
        self.ingest()
        old = self.path.read_bytes()
        self.ingest()
        self.assertEqual(old,self.path.read_bytes())
        rows = self.ingest(2)
        self.assertEqual(len(rows),2)
        self.assertEqual(len(m.classify(rows)[0]),1)
        self.assertEqual(m.checkpoint(reversed(rows)),self.path.read_text())

    def test_conflict(self):
        self.ingest()
        self.terminal['outcome']='loss'
        good,bad = m.classify(self.ingest(2))
        self.assertFalse(good)
        self.assertEqual(len(bad),2)
        self.assertIn('conflicting room',bad[0]['reasons'])

    def test_separation(self):
        self.ingest()
        for i in (2,3):
            self.rows[0]['room']=self.terminal['room']=ROOM+str(i)
            if i==2:
                self.meta['hash']='c'*64
            else:
                self.meta.update(name='Zhu Li ZhuLChimera', fixture='chimera-control', hash=HASH)
            rows=self.ingest(i)
        self.assertEqual(m.query(rows,KEY,'Reina',HASH)['samples'],1)
        self.assertEqual(m.query(rows,KEY,'Kaede',HASH)['samples'],1)
        self.assertEqual(m.query(rows,KEY,aggregate=True)['samples'],3)

    def test_outcomes(self):
        self.terminal['outcome']='tie'
        self.assertEqual(m.query(self.ingest(),KEY,'Reina',HASH)['outcomes'],{'tie':1})
        for value in ('unknown','other',None):
            self.terminal['outcome']=value
            self.write()
            self.check_excluded()
        del self.terminal['observation']
        self.terminal['outcome']='win'
        self.write()
        self.check_excluded()
        del self.terminal['outcome']
        self.write()
        self.check_excluded()

    def test_partial(self):
        del self.obs['rosterFingerprint']
        rows=self.ingest()
        self.assertEqual(len(m.classify(rows)[0]),1)
        self.assertEqual(m.query(rows,KEY,aggregate=True)['samples'],0)
        self.obs['truncated']=True
        self.write()
        self.check_excluded()
        self.obs['truncated']=False
        self.rows.insert(-2,dict(event='connection-end', attempt=1, reason='disconnect'))
        self.rows[-2]['attempt']=self.receipt['attempts']=2
        self.write()
        self.check_excluded()

    def test_bad_fields(self):
        event=self.obs['events'][-1]
        for target,key,value in [(self.obs,'schema','v2'),(self.obs,'ownSide','p3'),(event,'side','p3'),
                                 (event,'turn',-1),(event,'position',True),(event,'move','Private'),
                                 (event,'species','Private'),(event,'event','choice'),(self.obs,'previewObserved',False),
                                 (self.receipt,'terminalCount',2),(self.receipt,'ownerPauseAndDrain',False),
                                 (self.meta,'hash','bad'),(self.meta,'fixture','bad')]:
            old=target[key]
            target[key]=value
            self.write()
            self.check_excluded()
            target[key]=old
        self.obs['request']='Private'
        self.ingest()
        self.assertNotIn('Private',self.path.read_text())
        self.check_excluded()

    def test_files(self):
        self.check_excluded()
        self.write()
        original=self.log.read_bytes()
        m.update(self.path,self.root,'1','2')
        self.assertEqual(self.log.read_bytes(),original)
        for data in (original[:-1], b'{\n'+original, b'{"a":1,"a":2}\n'+original):
            self.log.write_bytes(data)
            self.check_excluded()
        self.rows.pop()
        self.write()
        self.check_excluded()
        del self.receipt['scope']
        self.write()
        self.check_excluded()

    def test_pre_mode_inventory(self):
        del self.meta['mode'],self.receipt['mode'],self.terminal['observation'],self.terminal['outcome']
        good,bad=m.classify(self.ingest())
        self.assertFalse(good)
        self.assertEqual(bad[0]['room'],ROOM)
        self.assertIn('legacy receipt',bad[0]['reasons'])

    def test_invalid_checkpoint(self):
        self.ingest()
        self.path.write_text(self.path.read_text().replace('Dondozo','Private'))
        with self.assertRaises(m.Excluded):
            self.ingest(2)

    def test_conflicting_log_and_bad_room(self):
        self.rows.insert(1,dict(self.terminal,outcome='loss'))
        self.write()
        self.check_excluded()
        self.rows.pop(1)
        self.terminal['room']=ROOM+'-Private'
        self.write()
        self.check_excluded()
