import collections
import json
from pathlib import Path

root=Path("results")
teams=json.loads((root/"validated.json").read_text())
standings=collections.defaultdict(collections.Counter)
fixtures=collections.Counter()
for path in sorted(root.glob("battles-*.jsonl")):
    with path.open() as stream:
        for line in stream:
            game=json.loads(line)
            a,b=game["home"],game["away"]
            fixtures[a,b]+=1
            for team in (a,b):
                if game["invalid"] or game["endedBy"]=="turncap": result="unresolved"
                elif game["winner"] is None: result="draw"
                else: result="win" if game["winner"]==team else "loss"
                standings[team][result]+=1
ids=[t["id"] for t in teams]
expected={(a,b) for a in ids for b in ids if a!=b}
for t in ids:
    for lab in ("Discovery","Commander"): expected.update([(t,lab),(lab,t)])
assert set(fixtures)==expected and all(n==1 for n in fixtures.values())
(root/"standings.json").write_text(json.dumps(standings,indent=2))
print(f"{len(fixtures)} completed battle records, {len(ids)} tournament entrants")
