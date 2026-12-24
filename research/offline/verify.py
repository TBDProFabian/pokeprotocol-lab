"""Recompute the offline report from native receipts. No network or live inputs."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

STAGES = ['screen','offspring','selection','holdout','alternative-leads','without-core','featured']

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def attribution(events):
    """Only direct, consecutive damage with an explicit move and no residual source."""
    move = None
    moves, hits, kos = Counter(), Counter(), Counter()
    for line in events:
        f = line.split('|')
        kind = f[1]
        if kind == 'move':
            move = f[3]
            moves[move] += 1
        elif kind in ('switch','drag','turn','-activate','-heal','faint'):
            move = None
        elif kind == '-damage':
            if any(x.startswith('[from]') for x in f[4:]):
                move = None
            if move:
                hits[move] += 1
                if 'fnt' in f[3]:
                    kos[move] += 1
    return dict(moves=moves,directDamageEvents=hits,immediateKOs=kos)

def paired(rows, challenger):
    byseed = defaultdict(dict)
    groups = defaultdict(Counter)
    for r in rows:
        k = (r['seed'],r['foe'],r['side'])
        require(r['name'] not in byseed[k], 'duplicate arm')
        byseed[k][r['name']] = int(r['win'])
    for (_,opponent,_), pair in byseed.items():
        require(set(pair)=={'control',challenger}, 'unmatched comparison')
        groups[opponent][pair[challenger]-pair['control']] += 1
    return {i:dict(gain=c[1],loss=c[-1],same=c[0]) for i,c in groups.items()}

def verify(directory):
    load=lambda key: json.loads((directory/(key+'.json')).read_text())
    report, field, frozen=load('report'),load('field')['field'],load('freeze')
    require(report['frozen']==frozen,'frozen roster differs')
    require((directory/'selected.txt').read_text()==report['all'][frozen['selected']]['text'],'paste mismatch')
    require([r['label'] for r in report['summary']]==STAGES,'missing or reordered stages')
    require(report['gates']['status']=='PROVISIONAL','this snapshot is a reused field')
    require(report['mode'] in ('froslass','commander','discovery'),'unknown track')
    evidence={}
    games=attempts=0
    for s in report['summary']:
        label=s['label']
        rows=load(label)
        require(len(rows)==s['count']*len(s['wins']) and rows,'truncated stage')
        expected={'selection':160,'holdout':200,'featured':20}.get(label,2*len(field['train' if label in ('screen','offspring') else 'test']))
        require(s['count']==expected and s['duplicate']==(label=='holdout'),'incorrect schedule')
        fold='train' if label in ('screen','offspring') else 'select' if label=='selection' else 'test'
        allowed={f['id'] for f in field[fold]} if label!='featured' else {54}
        counts=Counter()
        wins=Counter()
        unique=set()
        for r in rows:
            k=(r['name'],r['seed'])
            require(k not in unique and r['foe'] in allowed,'duplicate or leakage')
            unique.add(k)
            ev=r['evidence']
            require(ev['valid'] and ev['attempts']>0 and not any(ev[x] for x in ('rejected','recovered','defaults','fallbacks')), 'invalid battle')
            require(type(r['win']) is bool and len(set(r['own']))==len(set(r['opp']))==4,'invalid selection')
            require(any(x.startswith('|move|') for x in r['events']),'missing trace')
            counts[r['name']]+=1
            wins[r['name']]+=int(r['win'])
            weight=2 if s['duplicate'] and r['name']=='control' else 1
            attempts+=weight*ev['attempts']
            games+=weight
        require(dict(wins)==s['wins'] and set(counts.values())=={s['count']},'score mismatch')
        evidence[label]={'wins':dict(wins),'count':s['count']}
        if label in STAGES[3:]:
            evidence[label]['pairs']=paired(rows,frozen['challenger'])
            for name in wins:
                sub=[r for r in rows if r['name']==name]
                evidence[label][name]=dict(attribution(x for r in sub for x in r['events']),
                    openingPairs=Counter('+'.join(sorted(report['all'][name]['sets'][i]['species'] for i in r['own'][:2])) for r in sub))
    require(report['total']==dict(games=games,attempts=attempts),'totals mismatch')
    for phase in ('generation','evolution','validation'):
        doc=load(phase+'-coverage')
        require(doc['teams'] and all(t['modes'] and len(t['modes'][0]['selections'])==15 for t in doc['teams']),'incomplete coverage')
    evidence['missingPriority']=doc['missingPriority']
    evidence['gates']=report['gates']
    evidence['total']=report['total']
    return evidence

if __name__=='__main__':
    folder=Path(sys.argv[1])
    results=verify(folder)
    (folder/'audit.json').write_text(json.dumps(results,indent=2))
    print('INDEPENDENT RECEIPT CHECK',results['total'],results['gates'])
