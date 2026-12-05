"""Bounded documented API consumer, not a data mirror. Derived gap report only."""
import datetime as dt, json, pathlib, re, time, urllib.parse, urllib.request, sys
BASE="https://championsbattledata.com"
ATTR="Battle data provided by Pokémon Champions Battle Data (https://championsbattledata.com)"
def get(path,query=None):
    url=BASE+path+("?" + urllib.parse.urlencode(query) if query else "")
    req=urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"Poképrotocol research adapter/1.0 (personal competitive research)".encode("ascii","ignore").decode()})
    with urllib.request.urlopen(req,timeout=30) as res:
        if res.status!=200: raise RuntimeError(f"HTTP {res.status}")
        data=json.loads(res.read(2_000_001))
    time.sleep(1.5)
    return data
def ident(s): return re.sub(r'[^a-z0-9]','',s.lower())
def main():
    root=pathlib.Path(__file__).resolve().parents[2]
    dex=json.loads((root/'data/md/dex.json').read_text())
    seeds=json.loads((root/'data/md/synthetic-seeds.json').read_text())['teams']
    registered={s['id']:s for s in dex['species']}
    moves={m['id']:m for m in dex['moves']}
    # Explicit season, never silently use another season. M9 is the opening M-D ranked season.
    season=sys.argv[1] if len(sys.argv)>1 else 'M9'
    ranking=get('/api/rankings',{'format':'Doubles','season':season,'limit':20})
    assert ranking['format']=='Doubles' and ranking['season']==season, 'wrong format or season'
    rows=ranking['rankings']
    assert 1<=len(rows)<=20 and [r['position'] for r in rows]==list(range(1,len(rows)+1)), 'unexpected ranking schema'
    observed={}
    for t in seeds:
        for s in t['sets']:
            observed.setdefault(ident(s['species']),set()).update(ident(m) for m in s['moves'])
    gaps=[];unmapped=[];move_gaps=[]
    for row in rows:
        sid=row['showdownId']
        assert re.fullmatch('[a-z0-9]+',sid)
        if sid not in registered:
            unmapped.append({'id':sid,'rank':row['position']})
            continue
        if sid not in observed:
            gaps.append({'species':registered[sid]['name'],'rank':row['position']})
        data=get('/api/battle/Doubles/'+sid,{'season':season})
        assert data['format']=='Doubles' and data['showdownId']==sid and data['season']==season,'unexpected battle data scope'
        for m in data['rows']:
            if m['category'].lower()!='move' or int(m['rank'])>4:continue
            mid=ident(m['name'])
            if mid in moves and mid not in observed.get(sid,set()):
                move_gaps.append({'species':registered[sid]['name'],'move':moves[mid]['name'],'moveRank':m['rank']})
    out={'attribution':ATTR,'retrievedUtc':dt.datetime.now(dt.timezone.utc).isoformat(),'season':season,'format':'Doubles','scope':'Derived coverage gaps against pinned original synthetic field only; ranks are ordinal, move ranks are marginal, not joint sets. No raw API response retained. Not a tournament field.','rankingCount':len(rows),'missingSpecies':gaps,'unmappedIds':unmapped,'missingCommonMoves':move_gaps}
    p=root/'reports/shared/meta-gap-report.json';p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(out,indent=2)+'\n')
    print(json.dumps(out,indent=2))
if __name__=='__main__':main()
