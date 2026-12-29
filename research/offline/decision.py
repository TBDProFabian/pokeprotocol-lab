"""Offline roster decisions. No deployment, account, or ladder inputs."""
from collections import defaultdict
from random import Random
from statistics import mean

# Conservative screening defaults for human review. Freeze before opening a new panel.
RULES = dict(minEvents=5, minOpponents=20, minGain=.05, maxEventDrop=.15,
             maxStressDrop=.15, bootstrapSamples=5000)

def comparison(pairs, opponents):
    if set(pairs) != {o['id'] for o in opponents} or len(pairs)!=len(opponents):
        raise ValueError('incomplete opponent panel')
    by_event=defaultdict(list)
    for foe in opponents:
        c=pairs[foe['id']]
        by_event[foe['event']].append((c['gain']-c['loss'])/sum(c.values()))
    effects={k:mean(v) for k,v in by_event.items()}
    values=list(effects.values())
    rng=Random(1217)
    samples=sorted(mean(rng.choices(values,k=len(values))) for _ in range(RULES['bootstrapSamples']))
    return dict(events=effects,opponents=len(opponents),gain=mean(values),
                interval95=[samples[125],samples[-126]])

def stress(baseline, rows, kind):
    key=lambda r:(r['name'],r['foe'],r['side'],r['seed'])
    ref={key(r):r for r in baseline}
    out={}
    for r in rows:
        old=ref[key(r)]
        changed=(set(old['opp'][:2])!=set(r['opp'][:2]) if kind=='alternative-leads'
                 else set(old['own'])!=set(r['own']))
        item=out.setdefault(r['name'],dict(changed=0,unchanged=0))
        item['changed' if changed else 'unchanged']+=1
    return out

def endurance(rows):
    # Turns observed from first Commander activation until Dondozo faints or battle ends.
    by_arm=defaultdict(list)
    for r in rows:
        arm=by_arm[r['name']]
        start=None
        turn=0
        for line in r['events']:
            f=line.split('|')
            if f[1]=='turn':
                turn=int(f[2])
            if f[1]=='-activate' and f[2].startswith(r['side']) and 'Commander' in line and start is None:
                start=turn
            if start is not None and f[1]=='faint' and f[2].startswith(r['side']) and 'Dondozo' in f[2]:
                break
        if start is not None:
            arm.append(turn-start+1)
    return {k:dict(activations=len(v),observedTurns=mean(v) if v else None) for k,v in by_arm.items()}

def decide(*, eligible, external, independent, missing, stats, stress_delta,
           interventions, selected, endurance_delta=0):
    gaps=[]
    if not external: gaps.append('exact external review')
    if missing: gaps.append('priority opponents')
    construction='FAILED' if eligible is False else 'MISSING' if not external or eligible is not True else 'PASS'
    if not independent: gaps.append('independent opponent field')
    if not interventions: gaps.append('effective stress tests')
    if endurance_delta is None: gaps.append('Commander endurance')
    if len(stats['events'])<RULES['minEvents'] or stats['opponents']<RULES['minOpponents']:
        gaps.append('panel size')
    if not independent or missing or not interventions or endurance_delta is None:
        competitive='MISSING'
    elif 'panel size' in gaps:
        competitive='INCONCLUSIVE'
    elif (min(stats['events'].values()) < -RULES['maxEventDrop'] or
          stress_delta < -RULES['maxStressDrop'] or endurance_delta<0 or stats['interval95'][1]<0):
        competitive='FAILED'
    elif stats['gain']>=RULES['minGain'] and stats['interval95'][0]>0:
        competitive='PASS'
    else:
        competitive='INCONCLUSIVE'
    ready=selected and construction==competitive=='PASS' and not gaps
    return dict(technical='PASS',construction=construction,competitive=competitive,
                policy='FIXED - NOT EVALUATED',gaps=gaps,
                promotion='READY FOR REVIEW' if ready else 'RETAIN CONTROL')
