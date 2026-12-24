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

class IntegrityTests(TestCase):
    def test_slot_validation(self):
        from .verify import check_four
        check_four([0,5,1,2])
        for bad in ([0,1,2,3,3],[0,1,2,-1],[0,1,2,6],[0,1,1,2],[True,2,3,4]):
            with self.assertRaises(ValueError):
                check_four(bad)

    def test_duplicate_coverage(self):
        from .verify import coverage_complete
        from itertools import combinations
        def mode(i):
            return dict(mega=i,selections=[dict(slots=list(s)) for s in combinations(range(6),4) if i is None or i in s])
        teams=[dict(id='x',modes=[mode(None),mode(4)])]
        check=lambda:coverage_complete(teams,{'x'},{'x':[4]})
        check()
        rows=teams[0]['modes'][1]['selections']
        rows[0]=rows[1]
        with self.assertRaises(ValueError):
            check()
        teams[0]['modes'].pop()
        with self.assertRaises(ValueError):
            check()

    def test_paired_seeds(self):
        from .verify import schedule
        def plan(phase):return schedule('charizard',phase,3,[12,14])
        self.assertEqual(plan('holdout')[1:],('p2',14,'native'))
        for label in ('alternative-leads','without-core'):
            self.assertEqual(plan(label)[:3],plan('holdout')[:3])
            self.assertNotEqual(plan(label)[3],plan('holdout')[3])
        self.assertNotEqual(plan('screen')[0],plan('selection')[0])


class ExternalEvidenceTests(TestCase):
    def test_exact_review(self):
        from .verify import reviewed
        r=dict(sha='hash',date='2026-12-24',source='https://pokesynergy.app/',
               format='M-D Doubles',version='M-9',checked=20,mitigated=19,
               threats=['Heatran'],defense='Ground weakness',offense='Fairy coverage',
               speed='Speed plan',partner='Partner fit',damage='Damage ranges')
        self.assertTrue(reviewed(r,'hash',[r],'2026-12-31'))
        self.assertFalse(reviewed(r,'hash',[r],'2026-12-23'))
        self.assertFalse(reviewed(r,'hash',[r],'2027-01-01'))
        self.assertFalse(reviewed(r,'another',[r],'2026-12-24'))
        self.assertFalse(reviewed(r,'hash',[],'2026-12-24'))
        for change in (dict(source='https://example.com/'),dict(checked=21),
                       dict(threats=['Heatran','Heatran'],mitigated=18),dict(speed='')):
            bad=dict(r,**change)
            self.assertFalse(reviewed(bad,'hash',[bad],'2026-12-24'))

    def test_fresh_field(self):
        from .verify import fresh_field
        source=lambda n:'https://champforge.app/en/tournaments/'+str(n)
        base={c:c for c in 'abcdefghijklmnopqrst'}
        row=lambda id,day,event,six:dict(id=id,day=day,event=event,url=source(id),
                                        valid=True,team=[dict(species=c) for c in six])
        known=[row(1,10,'archive','abcdef'),row(2,24,'diagnostic','ghijkl')]
        panel=row(3,8,'new','mnopqr')
        check=lambda p: fresh_field(p,known,'2026-12-24',base)
        self.assertTrue(check([panel]))
        self.assertTrue(check([dict(panel,day=24)]))
        for change in (dict(day=1),dict(day=25),dict(event='diagnostic'),
                       dict(url=source(2)),dict(event='archive'),dict(id=1),
                       dict(valid=False),dict(team=known[0]['team'])):
            self.assertFalse(check([dict(panel,**change)]))
        self.assertFalse(check([]))
        self.assertFalse(check([panel,dict(panel,id=4,url=source(4))]))
        self.assertFalse(fresh_field([panel],known,'2027-01-25',base))
        base['ninetalesalola']='ninetales'
        alias=dict(known[0],rows=[['Alolan Ninetales'],*[[c] for c in 'bcdef']]); alias.pop('team')
        canonical=dict(panel,team=[dict(species='Ninetales-Alola'),*[dict(species=c) for c in 'bcdef']])
        self.assertFalse(fresh_field([canonical],[alias],'2026-12-24',base))

    def test_canonical_event_exposure(self):
        from .verify import fresh_field, prior_exposure
        src=lambda n,r: f'https://hoohbattletower.com/tournaments/M-D/online/{n}#rank-{r}'
        base={c:c for c in 'abcdefghijklmnopqrstuvwxyz'}
        row=lambda id,event,six,url: dict(id=id,day=8,event=event,url=url,valid=True,
                                           team=[dict(species=c) for c in six])
        known=[row(1,'old','abcdef',src(2679,1))]
        alias=row(2,'renamed','ghijkl',src(2679,2))
        novel=row(3,'novel','mnopqr',src(9999,1))
        duplicate=row(4,'renamed','stuvwx',src(9999,2))
        chk=lambda panel,archive: fresh_field(panel,archive,'2026-12-24',base)
        self.assertFalse(chk([alias],known))
        self.assertFalse(chk([novel,duplicate],[]))
        historical=prior_exposure([dict(url=src(2679,1).split('#')[0],teams=[],
                                        topHalf=[list('ghijkl')])])
        self.assertFalse(chk([alias],historical))
        self.assertFalse(chk([dict(novel,team=alias['team'])],historical))
        self.assertTrue(chk([novel],historical))

    def test_registered_froslass_freeze(self):
        from .verify import check_registered_freeze
        frozen=dict(candidateHash='frozen',controlHash='control',policy='heuristic')
        registered=dict(frozen=frozen)
        check_registered_freeze(dict(frozen),registered)
        for change in (dict(candidateHash='different'),dict(controlHash='different'),
                       dict(policy='adaptive')):
            with self.assertRaises(ValueError):
                check_registered_freeze(dict(frozen,**change),registered)
