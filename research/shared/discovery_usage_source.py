"""Build a bounded, attributed M-D usage gate from dated, measured sources."""
import datetime as dt
import json
import math
import pathlib
import sys

from .meta_adapter import ATTR, get, ident

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATEGORIES = {'move': 'move', 'moves': 'move', 'ability': 'ability', 'abilities': 'ability',
              'nature': 'nature', 'natures': 'nature', 'statalignment': 'nature', 'statalignments': 'nature',
              'alignment': 'nature', 'alignments': 'nature'}
LIMIT = 20

def extract(rows):
    facts = {key: {} for key in ('ability', 'move', 'nature')}
    for row in rows:
        group = CATEGORIES.get(ident(row['category']))
        if group is None:
            continue
        value = row.get('percentage_value')
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 <= value <= 100:
            continue
        name = ident(row['name'])
        if name:
            facts[group][name] = value
    return facts

def usage_bucket(percent, cutoff):
    return 'low' if percent < cutoff else 'active'

def main(output):
    source = json.loads((ROOT/'data/md/discovery-usage-seed.json').read_text())
    config = json.loads((ROOT/'data/md/discovery-mode.json').read_text())['usageQuarantine']
    threshold = config['belowPercent']
    assert 0 < threshold < 100
    assert source['regulation'] == config['regulation'] and source['format'] == config['format']
    species = {ident(key): value for key, value in source['speciesPercent'].items()}
    selected = sorted((sid for sid, value in species.items() if usage_bucket(value, threshold) == 'active'), key=lambda sid: (-species[sid], sid))[:LIMIT]
    sets = dict(source['setFallback'])
    failures = {}
    for sid in selected:
        try:
            data = get('/api/battle/Doubles/' + sid, {'season': source['season']})
            if data['format'] != 'Doubles' or data['season'] != source['season'] or data['showdownId'] != sid:
                raise ValueError('scope mismatch')
            facts = extract(data['rows'])
            if not any(facts.values()):
                raise ValueError('no measured set rows')
            if sid in sets:
                for key, measures in sets[sid]['facts'].items():
                    facts[key] = {**measures, **facts[key]}
            sets[sid] = {'source':'https://championsbattledata.com/api_guide', 'facts':facts}
        except (OSError, ValueError, KeyError) as exc:
            failures[sid] = str(exc)
    cuts = {}
    for sid, entry in sets.items():
        cuts[sid] = {
            'source':entry['source'],
            **{group: {name: usage_bucket(pct, threshold) for name, pct in facts.items()}
               for group, facts in entry['facts'].items()}
        }
    result = dict(regulation=source['regulation'], format=source['format'], season=source['season'],
                  threshold=threshold, comparison='below', speciesSource=source['speciesSource'], setAttribution=ATTR,
                  retrievedUtc=dt.datetime.now(dt.timezone.utc).isoformat(), attemptedForms=selected,
                  unavailableForms=failures,
                  species={key:usage_bucket(value, threshold) for key,value in species.items()},
                  sets=cuts)
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(dict(attempted=len(selected),unavailable=len(failures),setForms=len(cuts),
                          lowSpecies=[key for key,value in result['species'].items() if value=='low'],
                          setRows={group: sum(len(entry.get(group,{})) for entry in cuts.values()) for group in ('nature','move','ability')})))

if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]))
