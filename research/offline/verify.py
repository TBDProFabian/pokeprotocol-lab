"""Recompute the offline report from native receipts. No network or live inputs."""
from collections import Counter, defaultdict
from datetime import date
import re
import json
from pathlib import Path
import sys
from hashlib import sha256
from .decision import comparison, decide, stress, endurance, RULES
from .certification import benchmark_win_rate, qualify
from .supplemental import archived_benchmark, archived_priority, synthetic_priority
from .weekend import weekend_benchmark, DIGEST as WEEKEND_DIGEST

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

def incumbent_comparison(baseline, repeats, opponents):
    """A retained control is compared only to its exact deterministic replay.
    This tests reproducibility, not superiority or independent equivalence."""
    control=[r for r in baseline if r['name']=='control']
    require(bool(control) and repeats==control,'incumbent repeat mismatch')
    pairs=paired(control+[dict(r,name='incumbent-repeat') for r in repeats],'incumbent-repeat')
    return comparison(pairs,opponents)

def mechanical_paste(text):
    """Ignore only whitespace and explicit shiny presentation metadata."""
    return [line.strip() for line in text.splitlines()
            if line.strip() and line.strip() not in ('Shiny: Yes','Shiny: No')]

def check_four(slots):
    require(len(slots)==4 and all(type(i) is int and 0<=i<6 for i in slots)
            and len(set(slots))==4,'invalid bring-four')

def coverage_complete(teams, names, mega_slots):
    from itertools import combinations
    require(len(teams)==len(names) and {t['id'] for t in teams}==names,'coverage teams')
    for team in teams:
        modes=team['modes']
        expected={None,*mega_slots[team['id']]}
        require(len(modes)==len(expected) and {m['mega'] for m in modes}==expected,'coverage modes')
        for m in modes:
            valid={c for c in combinations(range(6),4) if m['mega'] is None or m['mega'] in c}
            actual=[tuple(s['slots']) for s in m['selections']]
            require(len(actual)==len(valid) and set(actual)==valid,'coverage selections')

def schedule(mode,label,i,foes):
    phase='holdout' if label in ('alternative-leads','without-core') else label
    return ('|'.join(['master-md-v1',mode,phase,str(i)]),'p2' if i%2 else 'p1',
            foes[i//2%len(foes)],{'alternative-leads':'reserve','without-core':'omit'}.get(label,'native'))

def reviewed(record, digest, refs, as_of):
    """Revalidate exact external evidence without trusting the runner's preflight."""
    if not isinstance(record, dict) or record not in refs or record.get('sha') != digest:
        return False
    try:
        age = (date.fromisoformat(as_of) - date.fromisoformat(record['date'])).days
        threats = record['threats']
        return (0 <= age <= 7 and record['source'] == 'https://pokesynergy.app/'
                and record['format'] == 'M-D Doubles' and bool(record['version'])
                and record['checked'] == 20 and isinstance(threats, list)
                and len(set(threats)) == len(threats)
                and type(record['mitigated']) is int and record['mitigated']>=0
                and type(record.get('neutral',0)) is int and record.get('neutral',0)>=0
                and record.get('unavailable',0)==0
                and len(threats) + record['mitigated'] + record.get('neutral',0) == record['checked']
                and (not record.get('neutral',0) or
                     (isinstance(record.get('neutralNames'),list) and len(record['neutralNames'])==record['neutral']
                      and len(set(threats+record['neutralNames']))==len(threats)+record['neutral']))
                and all(isinstance(record[k], str) and len(record[k].strip()) > 5
                        for k in ('defense','offense','speed','partner','damage')))
    except (KeyError, TypeError, ValueError):
        return False

def prior_exposure(events):
    return [dict(id=f"historical:{e['url']}:{i}", event='HT'+e['url'].split('/')[-1],
                 url=e['url'], rows=[[s] for s in six])
            for e in events for i,six in enumerate(
                [[row[0] for row in team] for team in e['teams']]+e['topHalf'])]

def fresh_field(opponents, known, as_of, base_species):
    """Weekly snapshot: age does not bar an unseen M-D event; no source/roster reuse."""
    try:
        cutoff = date.fromisoformat(as_of)
        if not opponents or len(opponents)>100 or (cutoff.year,cutoff.month)!=(2026,12):
            return False
        def normalize(species):
            k=re.sub(r'[^a-z0-9]', '', species.lower())
            for prefix,suffix in (('alolan','alola'),('hisuian','hisui'),
                                  ('galarian','galar'),('paldean','paldea')):
                if k.startswith(prefix) and k[len(prefix):]+suffix in base_species:
                    return k[len(prefix):]+suffix
            return k
        def roster(f, strict=False):
            species=([row['species'] for row in f['team']] if 'team' in f
                     else [row[0] for row in f['rows']])
            keys=[normalize(x) for x in species]
            if strict and (len(keys)!=6 or any(k not in base_species for k in keys)):
                raise ValueError('invalid roster species')
            return tuple(sorted(base_species.get(k,k) for k in keys))
        events, urls, ids = ({a['event'] for a in known}, {a['url'] for a in known},
                             {a['id'] for a in known})
        used={roster(a) for a in known}
        def event_source(url):
            return url.split('#')[0] if re.fullmatch(
                r'https://hoohbattletower\.com/tournaments/M-D/online/\d+(?:#rank-[1-8])?', url) else None
        exposed={event_source(a['url']) for a in known}
        labels_by_source, sources_by_label = {}, {}
        for f in opponents:
            if (type(f['day']) is not int or not 2<=f['day']<=cutoff.day
                or not isinstance(f['event'],str) or not f['event'] or f['event'] in events
                or type(f['id']) is not int or f['id'] in ids or f['url'] in urls
                or not re.fullmatch(r'https://(?:champforge\.app/en/tournaments/\w+|hoohbattletower\.com/tournaments/M-D/online/\d+#rank-[1-8])',f['url'])
                or f.get('valid') is not True):
                return False
            source=event_source(f['url'])
            if source is not None:
                if (source in exposed or labels_by_source.get(source,f['event'])!=f['event']
                    or sources_by_label.get(f['event'],source)!=source):
                    return False
                labels_by_source[source]=f['event']
                sources_by_label[f['event']]=source
            k=roster(f,True)
            if len(set(k))!=6 or k in used:
                return False
            ids.add(f['id']);urls.add(f['url']);used.add(k)
        return True
    except (KeyError, TypeError, ValueError):
        return False

def check_registered_freeze(frozen, registered):
    require(frozen == registered['frozen'], 'registered Froslass freeze mismatch')

def verify(directory):
    load=lambda key: json.loads((directory/(key+'.json')).read_text())
    report, field, frozen=load('report'),load('field')['field'],load('freeze')
    require(report['frozen']==frozen,'frozen roster differs')
    require((directory/'selected.txt').read_text()==report['all'][frozen['selected']]['text'],'paste mismatch')
    require([r['label'] for r in report['summary']]==STAGES,'missing or reordered stages')
    control_text=(directory/'control.txt').read_text()
    require(mechanical_paste(control_text)==mechanical_paste(report['all']['control']['text']) and
            sha256(control_text.strip().encode()).hexdigest()==frozen['controlHash'],'control mismatch')
    training=load('training-order')
    require(Counter(training)==Counter(f['id'] for f in field['train']),'training field mismatch')
    plan=load('seeds')['schedule']
    expected={f"master-md-v1|{report['mode']}|{phase}|{i}" for phase,n in
              [('screen',len(training)*2),('offspring',len(training)*2),('selection',160),('holdout',200),('featured',20)] for i in range(n)}
    require(set(plan)==expected and len({p['token'] for p in plan.values()})==len(expected),'native seed reuse')
    for label,entry in plan.items():
        require(entry['seed']==label or entry['seed'] in {label+'|retry-'+str(i) for i in range(1,128)},'seed label mismatch')
    candidate=frozen['challenger']
    team=report['all'][candidate]
    require(frozen['policy']=='heuristic' and candidate!='control','wrong comparison')
    require((directory/'challenger.txt').read_text()==team['text'] and
            sha256(team['text'].strip().encode()).hexdigest()==frozen['candidateHash'],'challenger mismatch')
    refs=json.loads(Path(__file__).with_name('reviews.json').read_text())
    control_external=reviewed(report['pre'],frozen['controlHash'],refs,report['date'])
    external=(control_external and reviewed(report['candidateReview'],frozen['candidateHash'],refs,report['date']))
    archive=[row for filename in ('sheets.json','dec24.json','dec24-final.json')
             for row in json.loads(Path(__file__).with_name(filename).read_text())]
    historical=json.loads(Path('research/dec17/field.json').read_text())
    known=archive+field['train']+field['select']+prior_exposure(historical)
    dex=json.loads(Path('data/md/dex.json').read_text())
    base_species={s['id']:s['baseSpecies'] for s in dex['species']}
    weekend=report.get('weekendBenchmark') is not None
    if weekend:
        repair=load('joint-repair')
        require(repair['repair']=='joint-pruning-v1' and repair['before']!=repair['after'],'missing legal joint repair')
        require(sha256(Path('champions-lab/src/engine/policy/heuristic.ts').read_bytes()).hexdigest()==repair['after'],'heuristic repair binding')
        require(report['mode']=='discovery' and report['weekendBenchmark']==WEEKEND_DIGEST and
                load('field')['sourceHash']==WEEKEND_DIGEST and
                weekend_benchmark(field,report['date'],base_species),'weekend archive provenance mismatch')
    independent=not weekend and fresh_field(field['test'],known,report['date'],base_species)
    if report['mode']=='froslass' and (independent or report.get('registeredFreeze') is not None):
        registered=json.loads(Path(__file__).with_name('froslass-freeze-20261224.json').read_text())
        check_registered_freeze(frozen,registered)
    baseline=[]
    changes={}
    drops=[]
    require(report['mode'] in ('froslass','commander','discovery','charizard'),'unknown track')
    evidence={}
    games=attempts=scored_games=control_repeat_games=0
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
            foes=training if fold=='train' else [54] if label=='featured' else [f['id'] for f in field[fold]]
            seed_key,side,foe,style=schedule(report['mode'],label,counts[r['name']],foes)
            require((r['seed'],r['side'],r['foe'],r['style'])==(plan[seed_key]['seed'],side,foe,style),'schedule mismatch')
            check_four(r['own'])
            check_four(r['opp'])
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
        replay_count=s['count'] if s['duplicate'] else 0
        execution=dict(scoredGames=len(rows),controlRepeatGames=replay_count,nativeGames=len(rows)+replay_count)
        for key,value in execution.items():
            if key in s: require(s[key]==value,'execution count mismatch')
        scored_games+=len(rows)
        control_repeat_games+=replay_count
        evidence[label]={'wins':dict(wins),'count':s['count'],**execution}
        if label in STAGES[3:]:
            evidence[label]['pairs']=paired(rows,frozen['challenger'])
            if label=='holdout':
                require(load('repeats')==[r for r in rows if r['name']=='control'],'repeat mismatch')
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
    items={item['name']:item.get('megaStone') or {} for item in dex['items']}
    routes={name:[i for i,s in enumerate(entry['sets']) if s['species'] in items.get(s['item'],{})] for name,entry in report['all'].items()}
    require(all(routes.values()),'missing Mega route')
    require(set(evidence['offspring']['wins'])==set(routes),'offspring omitted')
    for phase in ('generation','evolution','validation'):
        doc=load(phase+'-coverage')
        coverage_complete(doc['teams'],set(evidence['screen']['wins']) if phase=='generation' else set(routes),routes)
    evidence['missingPriority']=doc['missingPriority']
    evidence['interventions']=changes
    evidence['rules']=RULES
    evidence['frozen']=frozen
    delta=0
    target_deployed=True
    control_target_deployed=True
    control_endurance_delta=0
    if report['mode']=='commander':
        measures=evidence['endurance']=endurance(baseline)
        a,b=(measures[n]['observedTurns'] for n in (candidate,'control'))
        delta=None if None in (a,b) else a-b
        control_endurance_delta=None if b is None else 0
    evidence['gates']=decide(eligible=team['status'].get('eligible'),external=external,
        independent=independent,missing=doc['missingPriority'],stats=stats,stress_delta=min(drops),
        interventions=all(v['changed']>0 for arms in changes.values() for v in arms.values()),
        selected=frozen['selected']==candidate,endurance_delta=delta)
    if report['mode'] in ('froslass','charizard'):
        target='Charizard' if report['mode']=='charizard' else 'Froslass'
        stone='Charizardite Y' if target=='Charizard' else 'Froslassite'
        for name,idx in routes.items():
            sets=report['all'][name]['sets']
            require(len(idx)==1 and sets[idx[0]]['species']==target and sets[idx[0]]['item']==stone,'target Mega mismatch')
        for r in baseline:
            if r['mega']:
                require(routes[r['name']][0] in r['own'] and any(l.startswith('|-mega|'+r['side']) and '|'+target+'|' in l for l in r['events']),'wrong Mega activation')
        subset=[r for r in baseline if r['name']==candidate]
        counts=dict(brought=sum(any(team['sets'][i]['species']==target for i in r['own']) for r in subset),
                    evolved=sum(any(l.startswith('|-mega|'+r['side']) and '|'+target+'|' in l for l in r['events']) for r in subset))
        evidence[report['mode']]=counts
        require(counts['evolved']<=counts['brought'],'Mega participation mismatch')
        target_deployed=counts['evolved']>0
        control_target_deployed=any(l.startswith('|-mega|'+r['side']) and '|'+target+'|' in l
                                    for r in baseline if r['name']=='control' for l in r['events'])
        if not target_deployed:
            evidence['gates']['gaps'].append('no target Mega deployment')
            evidence['gates'].update(competitive='MISSING',promotion='RETAIN CONTROL')
    # Team benchmark qualification does not assert competitive superiority or generalization.
    if weekend:
        # Both alternate Mega routes are part of this particular registered six.
        # Do not qualify the proposed dual-mode roster if one route is never used.
        required={'Froslass','Salamence'}
        for name in routes:
            sets=report['all'][name]['sets']
            actual={sets[i]['species'] for i in routes[name]}
            require(actual==({'Froslass'} if name=='control' else required),'weekend Mega routes changed')
        def mega_counts(name):
            rows=[r for r in baseline if r['name']==name]
            return {species:sum(any(l.startswith('|-mega|'+r['side']) and '|'+species+'|' in l for l in r['events']) for r in rows)
                    for species in sorted(required)}
        modes=mega_counts(candidate)
        evidence['weekendMegaModes']={'candidate':modes,'control':mega_counts('control')}
        evidence['jointRepair']=repair
        target_deployed=all(modes.values())
        control_target_deployed=evidence['weekendMegaModes']['control']['Froslass']>0
    # Supplemental archived teams resolve threat coverage for certification only; never pool
    # their rows into the independent field or the promotion comparison.
    covered=set()
    supplemental_drops=[]
    if report['mode'] in ('froslass','commander') or weekend:
        arch=archived_priority(directory,frozen,base_species,report['mode'])
        synth=synthetic_priority(directory,frozen,report['mode'])
        evidence['supplementalPriority']=dict(archived=arch,synthetic=synth)
        covered.update(arch['covered'])
        supplemental_drops.extend(arch['stressDrops']+synth['stressDrops'])
    certification_missing=sorted(set(doc['missingPriority'])-covered)
    scope=('independent field' if independent else
           'archived benchmark' if weekend or archived_benchmark(field,archive,base_species,report['date']) else 'unverified')
    def build_certificate(name, exact_review, relative, stress_delta, deployed, endurance_delta, comparison_kind):
        benchmark=benchmark_win_rate(baseline,field['test'],name)
        digest=frozen['controlHash'] if name=='control' else frozen['candidateHash']
        cert=qualify(eligible=report['all'][name]['status'].get('eligible'),external=exact_review,
            benchmark_scope=scope,missing=certification_missing,stats=relative,
            win_rate=benchmark['winRate'],stress_delta=stress_delta,
            interventions=all(v['changed']>0 for arms in changes.values() for v in arms.values()),
            target_deployed=deployed,endurance_delta=endurance_delta)
        cert.update(candidateHash=digest,qualifiedHash=digest,qualifiedTeam=name,
            challengerHash=frozen['candidateHash'],format=frozen['format'],
            controlHash=frozen['controlHash'],policy=frozen['policy'],asOf=report['date'],
            benchmark=benchmark,missingPriority=certification_missing,
            mainFieldWasIndependent=independent,verifiedSupplementalPriority=sorted(covered),
            minStressDelta=stress_delta,relativeComparison=comparison_kind,
            nextAction='STOP REQUIRED OPTIMIZATION' if cert['status']=='PASS' else 'ADDRESS REPORTED GAPS; NO AUTOMATIC RETRY',
            claim='Offline benchmark qualification only; not a claim of independent superiority or live authorization.')
        return cert

    challenger_certificate=build_certificate(candidate,external,stats,min(drops+supplemental_drops),
                                           target_deployed,delta,'challenger versus incumbent')
    evidence['challengerCertificate']=challenger_certificate
    if frozen['selected']=='control':
        # No replacement means no relative regression from the incumbent. Require the
        # exact matched replay and all actual legality, review, coverage, intervention,
        # activation, endurance and absolute win-rate evidence, never candidate evidence.
        relative=incumbent_comparison(baseline,load('repeats'),field['test'])
        certificate=build_certificate('control',control_external,relative,0,control_target_deployed,
            control_endurance_delta,'unchanged incumbent versus exact deterministic replay; not independent')
        certificate['renderedPasteHash']=sha256(report['all']['control']['text'].strip().encode()).hexdigest()
        certificate['relativeStressComparison']='unchanged roster; no replacement regression; actual stress outcomes retained'
        certificate['stressOutcomes']={label:dict(wins=evidence[label]['wins']['control'],
            games=evidence[label]['count']) for label in ('alternative-leads','without-core')}
        certificate['endurance']=evidence.get('endurance',{}).get('control')
    else:
        certificate=challenger_certificate
    evidence['certificate']=certificate
    gates=evidence['gates']
    gates.update(certification=certificate['status'],certificationScope=scope,
                 certificationGaps=certificate['gaps'],optimization=gates['competitive'])
    # Retain the prior superiority rule and require challenger qualification too.
    if challenger_certificate['status']!='PASS' or frozen['selected']=='control':
        gates['promotion']='RETAIN CONTROL'
    evidence['total']=report['total']
    evidence['execution']=dict(scoredGames=scored_games,controlRepeatGames=control_repeat_games,nativeGames=games)
    return evidence

if __name__=='__main__':
    folder=Path(sys.argv[1])
    audit=folder/'audit.json'
    audit.unlink(missing_ok=True)
    try:
        results=verify(folder)
    except Exception:
        audit.write_text(json.dumps(dict(gates=dict(technical='FAILED',certification='BLOCKED',promotion='BLOCKED'))))
        raise
    print('OFFLINE COMPARISON',results['comparison'],results['interventions'],results.get('endurance'))
    (folder/'audit.json').write_text(json.dumps(results,indent=2))
    print('INDEPENDENT RECEIPT CHECK',results['total'],results['gates'])
    print('OFFLINE CERTIFICATE',json.dumps(results['certificate'],sort_keys=True))

