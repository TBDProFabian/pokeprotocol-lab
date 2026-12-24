from unittest import TestCase
from .verify import paired, attribution

class TestReport(TestCase):
    def test_unmatched(self):
        r=dict(seed='a',side='p1',foe=1,name='control',win=False)
        c=dict(r,name='new',win=True)
        self.assertEqual(paired([r,c],'new')[1]['gain'],1)
        for bad in ([r],[r,c,c],[r,dict(c,side='p2')],[r,dict(c,foe=3)]):
            with self.assertRaises(ValueError):
                paired(bad,'new')

    def test_exclude_indirect_ko(self):
        attack='|move|p1a: Test|Earth Power|p2a: Test'
        hit='|-damage|p2a: Test|0 fnt'
        self.assertEqual(attribution([attack,hit])['immediateKOs']['Earth Power'],1)
        for events in ([attack,hit+'|[from] psn'],[attack,'|turn|2',hit]):
            self.assertFalse(attribution(events)['immediateKOs'])
