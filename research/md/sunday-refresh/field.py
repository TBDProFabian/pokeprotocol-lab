"""Read the pinned Limitless snapshot. Retain each entrant once per event."""
import collections
import math
import json
import re
import unicodedata
from pathlib import Path

import sys
root = Path(sys.argv[1] if len(sys.argv)>1 else "snapshot")
out = Path(sys.argv[2] if len(sys.argv)>2 else "reports/md-sunday")
out.mkdir(parents=True, exist_ok=True)
events = []
entrants = []
common = collections.defaultdict(collections.Counter)
for event in json.loads((root/"events.json").read_text()):
    folder = root/event["id"]
    if not all((folder/n).exists() for n in ("details.html","standings.json")):
        events.append({"id":event["id"],"name":event["name"],"status":"source unavailable"}); continue
    rules = unicodedata.normalize("NFKC", re.sub("<[^>]+>", " ", (folder/"details.html").read_text()))
    title = unicodedata.normalize("NFKC", event["name"])
    md = re.search(r"\bM[- /]?D\b|regmd\b", title+" "+rules, re.I)
    old = re.search(r"\bM[- /]?C\b|regmc\b", title, re.I)
    report = {"id": event["id"], "name": title, "date":event["date"], "players":event["players"]}
    events.append(report)
    if old or not md:
        report["status"] = "different or unverified regulation"
        continue
    rows = json.loads((folder/"standings.json").read_text())
    cutoff = math.ceil(event["players"]/2)
    cut = [r for r in rows if 1 <= (r.get("placing") or 0) <= cutoff]
    report.update(status="included", cutoff=cutoff, publishedPlaces=len(cut), missingRosters=[])
    for row in rows:
        for pokemon in row.get("decklist") or []:
            if pokemon.get("nature") and pokemon.get("ability") and len(pokemon.get("attacks") or [])==4:
                signature=(pokemon["nature"], pokemon.get("item"), pokemon["ability"], tuple(sorted(pokemon["attacks"])))
                common[pokemon["id"]][signature]+=1
    for row in sorted(cut,key=lambda r:r["placing"]):
        roster = row.get("decklist") or []
        if len(roster)!=6:
            report["missingRosters"].append(row["placing"])
            continue
        entrants.append(dict(id=event["id"]+"/"+row["player"],event=event["id"],place=row["placing"],roster=roster))
# Preserve raw sheets for delta detection; never count changed inference as a new entrant.
(out/"raw-entrants.json").write_text(json.dumps(entrants))
for entry in entrants:
    for p in entry["roster"]:
        p["inferred"]=[]
        for (nature,item,ability,moves),count in common[p["id"]].most_common():
            if p.get("nature") not in (None,"",nature) or p.get("ability") not in (None,"",ability):continue
            if p.get("item") and p["item"]!=item:continue
            if not set(p.get("attacks") or []).issubset(moves):continue
            for key,value in (("nature",nature),("ability",ability),("attacks",list(moves))):
                if not p.get(key) or (key=="attacks" and len(p[key])<4):
                    p[key]=value
                    p["inferred"].append(key)
            break
(out/"entrants.json").write_text(json.dumps(entrants))
(out/"events.json").write_text(json.dumps(events,indent=2))
print(len(entrants),"published rosters")
