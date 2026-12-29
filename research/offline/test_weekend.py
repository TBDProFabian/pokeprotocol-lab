import json
from pathlib import Path
import unittest
from .weekend import weekend_benchmark, PATH
from .supplemental import species_key

class WeekendArchiveTest(unittest.TestCase):
    def test_joint_patch_unique_anchor(self):
        from .weekend_patch_joint import transform,OLD,NEW
        self.assertEqual(transform('prefix\n'+OLD+'\nsuffix'),'prefix\n'+NEW+'\nsuffix')
        with self.assertRaises(ValueError): transform(OLD+OLD)
        with self.assertRaises(ValueError): transform('no anchor')

    def test_exact_panel_and_altered_row(self):
        doc=json.loads(PATH.read_text())
        dex=json.loads(Path('data/md/dex.json').read_text())
        base={s['id']:s['baseSpecies'] for s in dex['species']}
        field=dict(train=[],select=[],test=[],excluded=[])
        seen=set()
        index=1000
        for source,fold in [('training','train'),('development','select'),('holdout','test')]:
            for r in doc['splits'][source]:
                roster=tuple(sorted(base[species_key(s['species'],base)] for s in r['sets']))
                if roster in seen:
                    field['excluded'].append([r['id'],'duplicate base-species roster'])
                    continue
                seen.add(roster)
                field[fold].append(dict(id=index,day=int(r['date'][-2:]),event=r['eventId'],
                      url=r['standingsUrl']+'#placing-'+str(r['placing']),sourceRow=r['id'],
                      rowDigest=r['rowDigest'],statPoints=r['statPoints'],team=r['sets'],valid=True))
                index+=1
        self.assertEqual([len(field[k]) for k in ('train','select','test')],[40,16,68])
        self.assertEqual(len(field['excluded']),13)
        self.assertTrue(weekend_benchmark(field,'2026-12-28',base))
        field['test'][0]['team'][0]['evs']['hp']+=1
        self.assertFalse(weekend_benchmark(field,'2026-12-28',base))
