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

from .decision import comparison, decide, stress, endurance

class DecisionTests(TestCase):
    def setUp(self):
        self.foes=[dict(id=i,event=str(i//4)) for i in range(20)]
        self.pairs={i:dict(gain=3,loss=1,same=6) for i in range(20)}
        self.good=dict(eligible=True,external=True,independent=True,missing=[],selected=True,
                       stress_delta=0,interventions=True,stats=comparison(self.pairs,self.foes))

    def test_complete_offline(self):
        self.assertEqual(decide(**self.good)['promotion'],'READY FOR REVIEW')
        for key in ('external','independent','interventions','eligible','selected'):
            self.assertEqual(decide(**dict(self.good,**{key:False}))['promotion'],'RETAIN CONTROL')
        self.assertEqual(decide(**dict(self.good,missing=['Staraptor']))['competitive'],'MISSING')

    def test_losses_ties_and_regressions(self):
        for gain,status in [(0,'FAILED'),(1,'INCONCLUSIVE')]:
            stats=comparison({i:dict(r,gain=gain) for i,r in self.pairs.items()},self.foes)
            result=decide(**dict(self.good,stats=stats))
            self.assertEqual(result['technical'],'PASS')
            self.assertEqual(result['competitive'],status)
            self.assertEqual(result['promotion'],'RETAIN CONTROL')
        for change in (dict(stress_delta=-.20),dict(endurance_delta=-1)):
            self.assertEqual(decide(**dict(self.good,**change))['competitive'],'FAILED')

    def test_event_clustering(self):
        self.pairs[0]=dict(gain=300,loss=100,same=600)
        self.assertEqual(comparison(self.pairs,self.foes),self.good['stats'])
        one=comparison(self.pairs,[dict(f,event='one') for f in self.foes])
        self.assertEqual(decide(**dict(self.good,stats=one))['competitive'],'INCONCLUSIVE')
        with self.assertRaises(ValueError):
            comparison(self.pairs,self.foes[:-1])

    def test_noop(self):
        r=dict(name='control',seed='a',side='p1',foe=1,own=[0,1,2,3],opp=[1,3,4,5])
        for kind in ('alternative-leads','without-core'):
            self.assertEqual(stress([r],[r],kind)['control']['changed'],0)
            alt=dict(r,own=[2,3,4,5],opp=[4,5,1,3])
            self.assertEqual(stress([r],[alt],kind)['control']['changed'],1)

    def test_commander(self):
        r=dict(name='c',side='p1',events=['|turn|1','|-activate|p1a: Dondozo|ability: Commander',
                 '|turn|2','|faint|p1a: Dondozo','|turn|3'])
        self.assertEqual(endurance([r])['c']['observedTurns'],2)
        self.assertIsNone(endurance([dict(r,side='p2')])['c']['observedTurns'])
