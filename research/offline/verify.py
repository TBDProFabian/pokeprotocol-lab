"""Recompute the offline report from native receipts. No network or live inputs."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys
from hashlib import sha256
from .decision import comparison, decide, stress, endurance, RULES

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
    candidate=frozen['challenger']
    team=report['all'][candidate]
    require(frozen['policy']=='heuristic' and candidate!='control','wrong comparison')
    require((directory/'challenger.txt').read_text()==team['text'] and
            sha256(team['text'].strip().encode()).hexdigest()==frozen['candidateHash'],'challenger mismatch')
    refs=json.loads(Path(__file__).with_name('reviews.json').read_text())
    def reviewed(record, digest):
        return bool(record and record in refs and record['sha']==digest)
    external=reviewed(report['pre'],frozen['controlHash']) and reviewed(report['candidateReview'],frozen['candidateHash'])
    archive=json.loads(Path(__file__).with_name('sheets.json').read_text())
    known=archive+field['train']+field['select']
    independent=all(f['day']>24 and all(f['event']!=a['event'] and f['url']!=a['url'] for a in known) for f in field['test'])
    baseline=[]
    changes={}
    drops=[]
    require(report['mode'] in ('froslass','commander','discovery','charizard'),'unknown track')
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
        if label in STAGES[3:]:
            require(set(s['wins'])=={'control',candidate},'wrong comparison arms')
        if label=='selection':
            require(set(s['wins'])==set(frozen['final']),'selection arms')
            ranking=sorted(frozen['final'], key=lambda x:-s['wins'][x])
            require(ranking[0]==frozen['selected'] and next(n for n in ranking if n!='control')==candidate,'selection changed')
        counts=Counter()
        wins=Counter()
        unique=set()
        for r in rows:
            k=(r['name'],r['seed'])
            require(k not in unique and r['foe'] in allowed,'duplicate or leakage')
            unique.add(k)
            if label in STAGES[3:]:
                i=counts[r['name']]
                phase='featured' if label=='featured' else 'holdout'
                require(r['seed']=='|'.join(['master-md-v1',report['mode'],phase,str(i)]) and
                        r['side']==('p2' if i%2 else 'p1') and
                        (label=='featured' or r['foe']==field['test'][i//2%len(field['test'])]['id']),'schedule mismatch')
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
            if label=='holdout':
                baseline=rows
                stats=comparison(evidence[label]['pairs'],field['test'])
                evidence['comparison']=stats
            elif label in ('alternative-leads','without-core'):
                changes[label]=stress(baseline,rows,label)
                drops.append((wins[candidate]-wins['control'])/s['count'])
            for name in wins:
                sub=[r for r in rows if r['name']==name]
                evidence[label][name]=dict(attribution(x for r in sub for x in r['events']),
                    openingPairs=Counter('+'.join(sorted(report['all'][name]['sets'][i]['species'] for i in r['own'][:2])) for r in sub))
    require(report['total']==dict(games=games,attempts=attempts),'totals mismatch')
    for phase in ('generation','evolution','validation'):
        doc=load(phase+'-coverage')
        require(doc['teams'] and all(t['modes'] and len(t['modes'][0]['selections'])==15 for t in doc['teams']),'incomplete coverage')
    evidence['missingPriority']=doc['missingPriority']
    evidence['interventions']=changes
    evidence['rules']=RULES
    evidence['frozen']=frozen
    delta=0
    if report['mode']=='commander':
        measures=evidence['endurance']=endurance(baseline)
        a,b=(measures[n]['observedTurns'] for n in (candidate,'control'))
        delta=None if None in (a,b) else a-b
    evidence['gates']=decide(eligible=team['status'].get('eligible'),external=external,
        independent=independent,missing=doc['missingPriority'],stats=stats,stress_delta=min(drops),
        interventions=all(v['changed']>0 for arms in changes.values() for v in arms.values()),
        selected=frozen['selected']==candidate,endurance_delta=delta)
    if report['mode'] in ('froslass','charizard'):
        target='Charizard' if report['mode']=='charizard' else 'Froslass'
        subset=[r for r in baseline if r['name']==candidate]
        counts=dict(brought=sum(any(team['sets'][i]['species']==target for i in r['own']) for r in subset),
                    evolved=sum(any(l.startswith('|-mega|'+r['side']) and '|'+target+'|' in l for l in r['events']) for r in subset))
        evidence[report['mode']]=counts
        require(counts['evolved']<=counts['brought'],'Mega participation mismatch')
        if not counts['evolved']:
            evidence['gates']['gaps'].append('no target Mega deployment')
            evidence['gates'].update(competitive='MISSING',promotion='RETAIN CONTROL')
    evidence['total']=report['total']
    return evidence

if __name__=='__main__':
    folder=Path(sys.argv[1])
    audit=folder/'audit.json'
    audit.unlink(missing_ok=True)
    try:
        results=verify(folder)
    except Exception:
        audit.write_text(json.dumps(dict(gates=dict(technical='FAILED',promotion='BLOCKED'))))
        raise
    print('OFFLINE COMPARISON',results['comparison'],results['interventions'],results.get('endurance'))
    (folder/'audit.json').write_text(json.dumps(results,indent=2))
    print('INDEPENDENT RECEIPT CHECK',results['total'],results['gates'])
