"""Shared static vulnerability audit. Does not replace actual damage or battle simulations."""
import argparse, itertools, json, math, pathlib
def read(p): return json.loads(pathlib.Path(p).read_text())
def audit(dex, team, opponents):
    species={s['name']:s for s in dex['species']}
    items={s['name']:s for s in dex['items']}
    moves={s['name']:s for s in dex['moves']}
    chart=dex['typeChart']
    sets=team['sets']
    assert len(sets)==6
    def profile(s,mega=False):
        sp=species[s['species']]
        ability=s['ability']
        if mega:
            route=items[s['item']]['megaStone']
            sp=species[route[s['species']]]
            ability=sp['abilities']['0']
        return dict(name=sp['name'],types=sp['types'],ability=ability)
    def multiplier(p,typ,move=None):
        a=p['ability']; ts=p['types']
        if typ=='Ground' and a=='Levitate': return 0
        if typ=='Water' and a in ('Water Absorb','Storm Drain','Dry Skin'): return 0
        if typ=='Electric' and a in ('Volt Absorb','Lightning Rod','Motor Drive'): return 0
        if typ=='Fire' and a in ('Flash Fire','Well-Baked Body'): return 0
        if typ=='Grass' and a=='Sap Sipper': return 0
        if move=='Freeze-Dry': return math.prod(2 if t=='Water' else chart['Ice'][t] for t in ts)
        if move=='Flying Press': return math.prod(chart['Fighting'][t]*chart['Flying'][t] for t in ts)
        return math.prod(chart[typ][t] for t in ts)
    def row(vals):
        return dict(multipliers=vals,weak=sum(v>1 for v in vals),resist=sum(0<v<1 for v in vals),immune=sum(v==0 for v in vals),severe=sum(v>=4 for v in vals),flag=sum(v>1 for v in vals)>=3 or (sum(v>1 for v in vals)>=2 and all(v>=1 for v in vals)))
    modes=[None]+[i for i,s in enumerate(sets) if (items.get(s['item'],{}).get('megaStone') or {}).get(s['species'])]
    threats={}
    for t in opponents:
        for s in t['sets']:
            for name in s['moves']:
                m=moves[name]
                if m['category']=='Status': continue
                threats.setdefault(name,dict(type=m['type'],sources=set()))['sources'].add(s['species'])
    report=[]
    for mode in modes:
        p=[profile(s,i==mode) for i,s in enumerate(sets)]
        types={typ:row([multiplier(x,typ) for x in p]) for typ in chart}
        exposure={name:{**row([multiplier(x,m['type'],name) for x in p]),'sources':sorted(m['sources'])} for name,m in threats.items()}
        subsets=[]
        for inds in itertools.combinations(range(6),4):
            if mode is not None and mode not in inds: continue
            risks={typ:row([types[typ]['multipliers'][i] for i in inds]) for typ in chart}
            move_risks={}
            for name,entry in exposure.items():
                result=row([entry['multipliers'][i] for i in inds])
                if result['flag']:
                    move_risks[name]={**result,'sources':entry['sources']}
            subsets.append(dict(slots=list(inds),risks={k:v for k,v in risks.items() if v['flag']},
                                moveRisks=move_risks))
        report.append(dict(mega=mode,profiles=p,types=types,flaggedMoves={k:v for k,v in exposure.items() if v['flag']},selections=subsets))
    return dict(id=team['id'],modes=report)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--dex',required=True);ap.add_argument('--teams',required=True);ap.add_argument('--field',required=True);ap.add_argument('--output',required=True)
    a=ap.parse_args();d=read(a.dex);ts=read(a.teams);field=read(a.field)
    if isinstance(ts,dict): ts=ts.get('teams',ts.get('finalists',[ts['winner']] if 'winner' in ts else [ts['selected']] if 'selected' in ts else []))
    if isinstance(field,dict): field=field.get('teams',[]) or sum([field.get(k,[]) for k in ('training','validation','finalField','holdout')],[])
    assert ts and field
    reports=[audit(d,t,field) for t in ts]
    names=sorted({s['species'] for t in field for s in t['sets']})
    required=['Staraptor','Regigigas','Dondozo','Sneasler']
    output=dict(scope='Static defensive exposure; no damage rolls, battle choices, or PokeSynergy execution. Selected common ability immunities only; conditional abilities/items, Scrappy, Mold Breaker, weather and actual damage require separate simulation.',opponentSpecies=names,missingPriority=[n for n in required if n not in names],teams=reports)
    p=pathlib.Path(a.output);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(output,indent=2)+'\n')
    for t in reports:
        print(json.dumps(dict(id=t['id'],modes=[dict(mega=m['mega'],flaggedTypes={k:v for k,v in m['types'].items() if v['flag']},flaggedMoves=list(m['flaggedMoves'])) for m in t['modes']])))
    print('Missing priority opponent species:',output['missingPriority'])
if __name__=='__main__': main()
