"""Bind the archived weekend benchmark to exact committed native field bytes."""
from hashlib import sha256
from pathlib import Path
import json
from .supplemental import species_key

PATH=Path('data/md/observed/weekly/2026-12-25_to_2026-12-28-52406374025/field.json')
DIGEST='b53e7e752cfeabccabac69eed625eb69595660faf252cf2adf1c378b561305c1'

def weekend_benchmark(field, as_of, base_species, path=PATH):
    try:
        raw=path.read_bytes()
        if sha256(raw).hexdigest()!=DIGEST or as_of!='2026-12-28':
            return False
        doc=json.loads(raw)
        if doc['regulation']!='M-D':
            return False
        index=1000
        used,excluded=set(),[]
        events={}
        for source,fold in [('training','train'),('development','select'),('holdout','test')]:
            actual=field[fold]
            expected_rows=[]
            for row in doc['splits'][source]:
                roster=tuple(sorted(base_species[species_key(s['species'],base_species)] for s in row['sets']))
                if len(set(roster))!=6:
                    return False
                if roster in used:
                    excluded.append([row['id'],'duplicate base-species roster'])
                    continue
                used.add(roster)
                if events.get(row['eventId'],fold)!=fold:
                    return False
                events[row['eventId']]=fold
                expected=dict(id=index,day=int(row['date'][-2:]),event=row['eventId'],
                    url=row['standingsUrl']+'#placing-'+str(row['placing']),sourceRow=row['id'],
                    rowDigest=row['rowDigest'],statPoints=row['statPoints'],team=row['sets'],valid=True)
                expected_rows.append(expected)
                index+=1
            if actual!=expected_rows:
                return False
        return index==1124 and field['excluded']==excluded
    except (OSError, KeyError, TypeError, ValueError):
        return False
