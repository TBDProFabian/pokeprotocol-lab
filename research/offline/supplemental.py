"""Verify supplemental priority-threat receipts without treating them as independent fields."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import re
from statistics import mean

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def key(x):
    return re.sub(r'[^a-z0-9]', '', x.lower())

def species_key(name, base_species):
    norm=key(name)
    for prefix,suffix in (('alolan','alola'),('hisuian','hisui'),
                          ('galarian','galar'),('paldean','paldea')):
        if norm.startswith(prefix) and norm[len(prefix):]+suffix in base_species:
            return norm[len(prefix):]+suffix
    return norm

def sheet_matches(sets, rows, base_species):
    if len(sets)!=6 or len(rows)!=6:
        return False
    def sig(s,i,a,n,m):
        return (species_key(s,base_species),key(i),key(a),key(n),tuple(key(x) for x in m))
    return all(sig(s['species'],s['item'],s['ability'],s['nature'],s['moves'])==sig(*r)
               for s,r in zip(sets,rows))

def archived_benchmark(field, archive, base_species, as_of):
    """Check exact archived source sheets and provenance, not prospective independence."""
    known={row['id']:row for row in archive}
    try:
        day=int(as_of[-2:])
        if not as_of.startswith('2026-12-') or not 2<=day<=31:
            return False
        roster=lambda f:tuple(sorted(base_species[species_key(s['species'],base_species)]
                                      for s in f['team']))
        used={roster(f) for fold in ('train','select') for f in field[fold]}
        event_used={f['event'] for fold in ('train','select') for f in field[fold]}
        source_event=lambda url:url.split('#')[0]
        prior={source_event(f['url']) for fold in ('train','select') for f in field[fold]}
        ids,urls=set(),set()
        for f in field['test']:
            ref=known[f['id']]
            if (f['valid'] is not True or not 2<=f['day']<=day or f['id'] in ids or f['url'] in urls
                or any(f[k]!=ref[k] for k in ('id','url','day','event'))
                or f['event'] in event_used or source_event(f['url']) in prior
                or not sheet_matches(f['team'],ref['rows'],base_species)):
                return False
            six=roster(f)
            if len(set(six))!=6 or six in used:
                return False
            ids.add(f['id']);urls.add(f['url']);used.add(six)
        return bool(ids)
    except (KeyError,TypeError,ValueError):
        return False

def four(slots):
    return len(slots)==4 and all(type(i) is int and 0<=i<6 for i in slots) and len(set(slots))==4

def validate_rows(rows, styles, count, seed_prefix, opening, move, synthetic=False, mode='froslass'):
    """Schedules, mirrored seats, unique native tokens, valid choices, actual forced leads,
    outcome logs and recomputed per-style scores, not supplied summaries."""
    index={}
    seeds={}
    tokens={}
    for r in rows:
        k=(r['arm'],r['seed'])
        require(k not in index and r['arm'] in ('control','candidate'),'supplement duplicate arm')
        index[k]=r
        token=r['token']
        require(isinstance(token,str) and bool(token) and tokens.get(token,r['seed'])==r['seed']
                and seeds.get(r['seed'],token)==token,'supplement native seed mismatch')
        tokens[token]=r['seed'];seeds[r['seed']]=token
    require(len(index)==len(styles)*count*2,'supplement truncated stage')
    summary={}
    for style in styles:
        summary[style]={}
        for arm in ('control','candidate'):
            wins=0
            tally=Counter()
            for i in range(count):
                seed='|'.join([*seed_prefix,style,str(i)])
                require((arm,seed) in index,'supplement missing scheduled row')
                r=index[(arm,seed)]
                side='p2' if i%2 else 'p1'
                other='p1' if side=='p2' else 'p2'
                require(r['style']==style and r['side']==side and type(r['win']) is bool
                        and four(r['selected']) and four(r['opposing']),'supplement schedule or selection')
                require(style=='natural' or r['opposing'][:2]==opening,'supplement intervention no-op')
                e=r['evidence']
                require(e['valid'] is True and type(e['attempts']) is int and e['attempts']>0
                        and not any(e[x] for x in ('rejected','recovered','defaults','fallbacks')),
                        'supplement invalid native battle')
                events=r['events']
                require(any(l.startswith('|move|') for l in events) and
                        [l for l in events if l.startswith('|win|')]==['|win|'+(side if r['win'] else other)],
                        'supplement terminal mismatch')
                regi=opening[0] if synthetic else opening[1]
                brought=regi in r['opposing']
                used=any(l.startswith('|move|'+other) and '|'+move+'|' in l for l in events)
                mega=any(l.startswith('|-mega|'+side) and '|Froslass|' in l for l in events)
                if synthetic:
                    require(r['hasDoodle'] is used and r['activated'] is mega,'supplement move evidence')
                    tally['regigigasLed']+=regi in r['opposing'][:2]
                else:
                    require(r['skillSwapUsed'] is used and r['froslassMega'] is mega and r['regigigasBrought'] is brought,
                            'supplement move evidence')
                if mode=='commander':
                    activated=any(l.startswith('|-activate|'+side) and 'Commander' in l for l in events)
                    require(r['commanderActivated'] is activated,'supplement Commander activation mismatch')
                    tally['commander']+=activated
                wins+=r['win']
                tally['regigigasBrought']+=brought
                tally['doodleUsed' if synthetic else 'skillSwapUsed']+=used
                tally['froslassMega']+=mega
                tally['decisions']+=e['attempts']
            summary[style][arm]=dict(games=count,wins=wins,**tally)
    return summary

def archived_priority(directory, frozen, base_species, mode='froslass'):
    """A completed archival Regigigas test can cover the threat for benchmark certification.
    It is not pooled into primary comparison, independent field, or promotion evidence."""
    path=directory/'regigigas-archived.json'
    if not path.exists():
        return dict(covered=[],stressDrops=[],notes=['archived Regigigas receipt missing'])
    doc=json.loads(path.read_text())
    source=json.loads(Path(__file__).with_name('regigigas-archive.json').read_text())
    require(doc['registered']==frozen and doc['archiveSha']==source['archiveSha256']
            and doc['scope']==source['scope'],'supplement archive provenance or freeze')
    require(len(doc['cases'])==len(source['fixtures'])==2,'supplement archive fixtures')
    by_case={}
    for case,fixture in zip(doc['cases'],source['fixtures']):
        require(case['fixture']==fixture and case['spread']=='inferred','supplement source changed')
        if case['rejection'] is not None:
            require(case['rows']==[],'quarantined supplement scored')
            continue
        sets=case['sets']
        rows=[[m['id'],m['item'],m['ability'],m['nature'],m['attacks']] for m in fixture['decklist']]
        require(sheet_matches(sets,rows,base_species),'supplement archived build mismatch')
        require(all(s['level']==50 and sum(s['evs'].values())==66 and
                    all(type(v) is int and 0<=v<=32 for v in s['evs'].values()) for s in sets),
                'supplement inferred spread invalid')
        opening=[next(i for i,s in enumerate(sets) if s['species']==n) for n in ('Starmie','Regigigas')]
        summary=validate_rows(case['rows'],('natural','forced-skill-swap-opening'),24,
                              (('archived-regigigas-v1' if mode=='froslass' else 'commander-archived-regigigas-v1'),fixture['eventId']),opening,'Skill Swap',mode=mode)
        require(summary==case['summary'],'supplement archived score mismatch')
        by_case[fixture['eventId']]=summary
    if len(by_case)!=2:
        return dict(covered=[],stressDrops=[],notes=['archived Regigigas fixture quarantined'],events=by_case)
    styles=('natural','forced-skill-swap-opening')
    style_drops=[mean((s[style]['candidate']['wins']-s[style]['control']['wins'])/24 for s in by_case.values())
                 for style in styles]
    # Event-level cap, pool the two predeclared preview modes per fixture; retain all subgroups.
    event_drops={eid:mean((s[style]['candidate']['wins']-s[style]['control']['wins'])/24 for style in styles)
                 for eid,s in by_case.items()}
    exercised=all(sum(s[styles[1]][arm]['skillSwapUsed'] for s in by_case.values())>0
                   for arm in ('candidate','control'))
    return dict(covered=['Regigigas'] if exercised else [],stressDrops=style_drops+list(event_drops.values()),
                styleDrops=dict(zip(styles,style_drops)),eventDrops=event_drops,events=by_case,
                notes=[] if exercised else ['Skill Swap not exercised in both arms'])

def synthetic_priority(directory,frozen,mode='froslass'):
    path=directory/'regigigas-stress.json'
    if not path.exists():
        return dict(stressDrops=[],notes=['synthetic Regigigas stress receipt missing'])
    doc=json.loads(path.read_text())
    require(doc['registered']==frozen and doc['fixture']=='directed/md/commander-structural/search.ts:stress-regigigas-doodle',
            'supplement synthetic freeze or fixture')
    require([s['species'] for s in doc['foe'][:3]]==['Regigigas','Whimsicott','Grafaiai'],
            'supplement synthetic roster mismatch')
    styles=('natural','forced-doodle-opening')
    summary=validate_rows(doc['rows'],styles,48,(mode+'-regigigas-stress-v1',),[0,2],'Doodle',True,mode)
    require(summary==doc['byStyle'],'supplement synthetic score mismatch')
    return dict(stressDrops=[(summary[s]['candidate']['wins']-summary[s]['control']['wins'])/48 for s in styles],
                summary=summary,notes=[])
