import random
import unittest

from research.shared.coverage_audit import audit


TYPES=['Water','Dragon','Grass','Ground','Fire','Steel','Ice','Flying','Fighting','Normal']
CHART={attack:{target:1 for target in TYPES} for attack in TYPES}
CHART['Ice'].update(Grass=2,Dragon=2,Water=.5,Fire=.5,Steel=.5,Flying=2)
CHART['Ground'].update(Fire=2,Steel=2,Grass=.5,Flying=0)
CHART['Fighting'].update(Steel=2,Flying=.5)
CHART['Flying'].update(Grass=2,Steel=.5,Fighting=2)
MONS=[('Dondozo',['Water']),('Tatsugiri-Droopy',['Water','Dragon']),('Rillaboom',['Grass']),
      ('Incineroar',['Fire']),('Heatran',['Fire','Steel']),('Latias',['Dragon']),
      ('Tatsugiri-Droopy-Mega',['Water','Dragon']),('Latias-Mega',['Dragon'])]
DEX={'typeChart':CHART,
     'species':[{'name':name,'types':types,'abilities':{'0':'Levitate' if name.startswith('Latias') else 'Special Order'}} for name,types in MONS],
     'items':[{'name':'Tatsugirinite','megaStone':{'Tatsugiri-Droopy':'Tatsugiri-Droopy-Mega'}},
              {'name':'Latiasite','megaStone':{'Latias':'Latias-Mega'}}],
     'moves':[{'name':name,'type':type_,'category':'Special'} for name,type_ in
              [('Freeze-Dry','Ice'),('Earth Power','Ground'),('Flying Press','Fighting')]]}
TEAM={'id':'fixture','sets':[
    {'species':name,'ability':'Levitate' if name=='Latias' else 'Pressure',
     'item':{'Tatsugiri-Droopy':'Tatsugirinite','Latias':'Latiasite'}.get(name,'')}
    for name,_ in MONS[:6]]}
FIELD=[{'sets':[{'species':'Fixture','moves':[move['name'] for move in DEX['moves']]}]}]


class CoverageDebug(unittest.TestCase):
    def test_freeze_dry_exposure_on_selected_four(self):
        result=audit(DEX,TEAM,FIELD)
        base=result['modes'][0]
        four=next(x for x in base['selections'] if x['slots']==[0,1,2,3])
        self.assertNotIn('Ice',four['risks'])
        self.assertEqual(four['moveRisks']['Freeze-Dry']['multipliers'],[2,4,2,.5])

    def test_generated_slot_orders_and_mega_modes(self):
        for seed in (601,927,1833):
            rng=random.Random(seed)
            for _ in range(64):
                sets=rng.sample(TEAM['sets'],6)
                result=audit(DEX,{'id':str(seed),'sets':sets},FIELD)
                self.assertEqual(len(result['modes']),3)
                for mode in result['modes']:
                    self.assertEqual(len(mode['selections']),15 if mode['mega'] is None else 10)
                    for selection in mode['selections']:
                        slots=selection['slots']
                        if mode['mega'] is not None:
                            self.assertIn(mode['mega'],slots)
                        for move in DEX['moves']:
                            name=move['name']
                            expected=[]
                            for i in slots:
                                species=sets[i]['species']
                                types=dict(MONS)[species]
                                value=1
                                for typ in types:
                                    if name=='Freeze-Dry':
                                        value*=2 if typ=='Water' else CHART['Ice'][typ]
                                    elif name=='Flying Press':
                                        value*=CHART['Flying'][typ]*CHART['Fighting'][typ]
                                    else:
                                        value*=CHART['Ground'][typ]
                                expected.append(0 if species=='Latias' and name=='Earth Power' else value)
                            weak=sum(x>1 for x in expected)
                            flag=weak>=3 or weak>=2 and min(expected)>=1
                            if flag:
                                self.assertEqual(selection['moveRisks'][name]['multipliers'],expected)
                            else:
                                self.assertNotIn(name,selection['moveRisks'])


if __name__=='__main__':
    unittest.main()
