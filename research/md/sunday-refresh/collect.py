"""Refresh completed Limitless events, retaining the previous snapshot as an immutable control."""
from pathlib import Path
import json, urllib.request, time, shutil, re
from datetime import datetime, timezone
base="https://play.limitlesstcg.com/api/tournaments"
old=Path("previous-snapshot")
out=Path("snapshot"); out.mkdir(exist_ok=True)
def fetch(url):
    for attempt in range(3):
        try:
            req=urllib.request.Request(url,headers={"User-Agent":"Pokeprotocol research/1.0 (bounded public tournament results)"})
            with urllib.request.urlopen(req,timeout=30) as response: result=response.read()
            time.sleep(0.6)
            return result
        except OSError:
            if attempt==2: raise
            time.sleep(2**attempt)
events={}
for page in range(1,11):
    rows=json.loads(fetch(f"{base}?game=VGC&limit=100&page={page}"))
    for row in rows:
        if row["date"]>="2026-12-02":events[row["id"]]=row
    if not rows or min(r["date"] for r in rows)<"2026-12-02": break
else: raise RuntimeError("Pagination cap reached")
previous={r["id"]:r for r in json.loads((old/"events.json").read_text())}
for event_id,row in previous.items(): events.setdefault(event_id,row)
report=[]
completed=[]
for event_id,row in sorted(events.items(),key=lambda x:x[1]["date"]):
    folder=out/event_id;folder.mkdir(exist_ok=True)
    prior=old/event_id
    # Refresh recent events and any missing older records. Reuse older archived data.
    reuse=event_id in previous and row["date"][:10]<"2026-12-06" and all((prior/n).exists() for n in ("details.html","standings.json"))
    try:
        if reuse:
            for n in ("details.html","standings.json"): shutil.copyfile(prior/n,folder/n)
        else:
            (folder/"details.html").write_bytes(fetch(f"https://play.limitlesstcg.com/tournament/{event_id}/details"))
            (folder/"standings.json").write_bytes(fetch(f"{base}/{event_id}/standings"))
        standings=json.loads((folder/"standings.json").read_text())
        if not isinstance(standings,list) or not any(r.get("placing")==1 for r in standings):
            report.append(dict(id=event_id,name=row["name"],status="no final winner/standings"));continue
        completed.append(row)
        report.append(dict(id=event_id,name=row["name"],players=row["players"],status="reused" if reuse else "refreshed",newEvent=event_id not in previous))
    except (OSError,ValueError,TypeError) as e:
        report.append(dict(id=event_id,name=row["name"],status="unavailable",error=str(e)))
        if all((prior/n).exists() for n in ("details.html","standings.json")):
            for n in ("details.html","standings.json"):shutil.copyfile(prior/n,folder/n)
            completed.append(previous[event_id])
(out/"events.json").write_text(json.dumps(completed))
(out/"refresh-report.json").write_text(json.dumps({"retrievedAt":datetime.now(timezone.utc).isoformat(),"source":base,"events":report},indent=2))
print(json.dumps({"previousEvents":len(previous),"availableEvents":len(completed),"newEvents":[x for x in report if x.get("newEvent")]}))
