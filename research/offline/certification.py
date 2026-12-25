"""Benchmark qualification is distinct from superiority and deployment.

Historical and previously used archived fields may qualify a frozen build; the claim
is confined to the recorded simulator and benchmark. A prospective field and the
original superiority rule remain prerequisites for promoting an incumbent replacement.
"""
from collections import defaultdict
from statistics import mean
from .decision import RULES

CERTIFICATION_RULES = dict(
    minEvents=RULES['minEvents'], minOpponents=RULES['minOpponents'],
    minBenchmarkWinRate=.50, nonInferiorityMargin=RULES['minGain'],
    maxEventDrop=RULES['maxEventDrop'], maxStressDrop=RULES['maxStressDrop'],
)

def benchmark_win_rate(rows, opponents, candidate):
    """Equal opponents within each event, equal events across the field."""
    lookup={o['id']:o['event'] for o in opponents}
    events=defaultdict(lambda: defaultdict(list))
    for row in rows:
        if row['name']==candidate:
            events[lookup[row['foe']]][row['foe']].append(int(row['win']))
    if {k for roster in events.values() for k in roster}!=set(lookup):
        raise ValueError('incomplete win-rate panel')
    by_event={event:mean(mean(rounds) for rounds in roster.values())
              for event,roster in events.items()}
    return dict(winRate=mean(by_event.values()), events=by_event)

def qualify(*, eligible, external, benchmark_scope, missing, stats, win_rate,
            stress_delta, interventions, target_deployed=True, endurance_delta=0):
    """Practical equivalence suffices; no gain or selection-ranking requirement."""
    rules=CERTIFICATION_RULES
    gaps=[]
    if eligible is not True: gaps.append('team eligibility')
    if not external: gaps.append('exact external review')
    if benchmark_scope not in ('archived benchmark', 'independent field'):
        gaps.append('benchmark provenance')
    if missing: gaps.append('priority opponents')
    if not interventions: gaps.append('effective stress tests')
    if not target_deployed: gaps.append('no target Mega deployment')
    if endurance_delta is None: gaps.append('Commander endurance evidence')
    if len(stats['events'])<rules['minEvents'] or stats['opponents']<rules['minOpponents']:
        gaps.append('panel size')
    if win_rate is None: gaps.append('benchmark win rate')
    # Report known measured failures even when a separate evidence gap blocks qualification.
    failures=[]
    low,high=stats['interval95']
    if eligible is False: failures.append('team eligibility')
    if win_rate is not None and win_rate<rules['minBenchmarkWinRate']: failures.append('benchmark win rate')
    if stats['events'] and min(stats['events'].values())<-rules['maxEventDrop']: failures.append('event regression')
    if stress_delta<-rules['maxStressDrop']: failures.append('stress regression')
    if endurance_delta is not None and endurance_delta<0: failures.append('Commander endurance regression')
    if high < -rules['nonInferiorityMargin']: failures.append('relative interval below margin')
    uncertainties=['relative interval crosses non-inferiority margin'] if low<=-rules['nonInferiorityMargin'] else []
    if eligible is False:
        status='FAILED'
    elif gaps:
        status='MISSING'
    elif failures:
        status='FAILED'
    elif uncertainties:
        status='INCONCLUSIVE'
    else:
        status='PASS'
    return dict(status=status,scope=benchmark_scope,gaps=gaps,failures=failures,
                uncertainties=uncertainties,benchmarkWinRate=win_rate,relativeInterval95=stats['interval95'],
                rules=rules,liveAuthorization=False)
