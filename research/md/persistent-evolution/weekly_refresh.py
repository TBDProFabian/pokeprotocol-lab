"""Bounded, attributable weekly M-D tournament collection (America/Chicago)."""
import argparse
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from collect_limitless import HOST, fetch
from limitless_archive import archive_to_snapshot, EVENT_ID, VisibleText

CENTRAL = ZoneInfo("America/Chicago")
COMPLETED = HOST + "/tournaments/completed?game=VGC"

def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")

class CompletedLinks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.events=set()
    def handle_starttag(self, tag, attrs):
        if tag!="a": return
        href=dict(attrs).get("href","")
        url=urlsplit(href)
        if url.netloc and url.netloc!="play.limitlesstcg.com": return
        m=re.fullmatch(r"/tournament/([A-Za-z0-9_-]{1,80})(?:/(?:standings|details))?/?",url.path)
        if m: self.events.add(m[1])

def additional_restriction(details):
    """Catch explicit nonstandard tournament constraints, not generic Custom format labels."""
    page=VisibleText()
    page.feed(details)
    text=" ".join(" ".join(page.chunks).split())
    rules=(
        (r"\b(?:not|no)\s+(?:reg(?:ulation)?\s+)?m[-–/]d\b","explicitly not standard M-D"),
        (r"\bspecial\s+format\s*:\s*only\s+(?:the\s+)?pok[eé]mon\b|"
         r"\bonly\s+the\s+pok[eé]mon\s+listed\b|\blegal\s+list\s+of\s+pok[eé]mon\b",
         "organizer-restricted species pool"),
        (r"\bclosed\s+team\s*sheet\b|\bswitch\s+between\s+different\s+teams\b|\bteam\s+flexibility\b",
         "closed or changeable team format"),
        (r"\bbanned\s+moves\s*:\s*(?!none\b)\S","organizer-specific move restriction"),
    )
    for pattern,reason in rules:
        if re.search(pattern,text,re.I): return reason
    return None

def window(anchor=None, weekend=False, now=None):
    today=(now or datetime.now(timezone.utc)).astimezone(CENTRAL).date()
    sunday=anchor or today-timedelta(days=(today.weekday()+1)%7)
    if sunday.weekday()!=6 or sunday>today or sunday<date(2026,12,6):
        raise ValueError("anchor must be an elapsed or current M-D Sunday")
    start=max(date(2026,12,2),sunday-timedelta(days=2 if weekend else 7))
    end=sunday+timedelta(days=1)
    return start,end

def collect_week(root, start, end, download=fetch):
    root.mkdir(parents=True,exist_ok=False)
    raw=root/"raw"
    receipts={}
    def get(relative,url):
        data=download(url)
        if not data or len(data)>10_000_000: raise ValueError("invalid source body")
        path=raw/relative
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(data)
        receipts[relative]={"url":url,"sha256":sha256(data).hexdigest(),"bytes":len(data)}
        return data
    completed=CompletedLinks()
    completed.feed(get("completed.html",COMPLETED).decode("utf-8"))
    items=[]; seen=set(); previous=None
    for page in range(1,21):
        url=HOST+f"/api/tournaments?game=VGC&limit=100&page={page}"
        rows=json.loads(get(f"pages/{page}.json",url))
        if not isinstance(rows,list) or len(rows)>100: raise ValueError("invalid event listing")
        for row in rows:
            ident=row["id"]
            when=datetime.fromisoformat(row["date"].replace("Z","+00:00"))
            if (not isinstance(ident,str) or not EVENT_ID.fullmatch(ident) or ident in seen
                or when.tzinfo is None or (previous is not None and when>previous)):
                raise ValueError("duplicate, malformed or unordered event listing")
            seen.add(ident);previous=when
            day=when.astimezone(CENTRAL).date()
            if start<=day<end:
                if row.get("game")!="VGC" or type(row.get("players")) is not int or row["players"]<2:
                    raise ValueError("invalid VGC listing metadata")
                # A link on the platform's completed-tournaments list corroborates completion.
                # Never override an explicit false or claim completion for a missing listing.
                item=dict(row)
                if ident in completed.events and item.get("finished") is not False:
                    item["finished"]=True
                items.append(item)
        if len(rows)<100 or (previous is not None and previous.astimezone(CENTRAL).date()<start):
            break
    else: raise ValueError("listing scan exhausted before window boundary")
    if not items: raise ValueError("no completed/listed event candidates in window")
    dump(raw/"events.json",items)
    for e in items:
        if e.get("finished") is False: continue
        ident=e["id"]
        get(ident+"/details.html",HOST+f"/tournament/{ident}/details")
        get(ident+"/standings.json",HOST+f"/api/tournaments/{ident}/standings")
    # Archive adapter uses UTC dates; the extra day admits the last Central evening.
    as_of=(end+timedelta(days=1)).isoformat()
    snapshot=archive_to_snapshot(raw,HOST+"/api",as_of)
    # Prior generic format rules are necessary but not sufficient for a standard,
    # locked open-sheet competitive sample. Keep these normalized rows in quarantine
    # for later research, and never feed them into the native standard importer.
    admitted=[]; quarantined=[]
    for entry in snapshot["events"]:
        ident=entry["event"]["id"]
        restriction=additional_restriction((raw/ident/"details.html").read_text(encoding="utf-8"))
        if restriction:
            snapshot["archiveEvidence"]["excludedEvents"].append({"id":ident,"reason":restriction})
            quarantined.append(entry)
        else:
            admitted.append(entry)
    snapshot["events"]=admitted
    snapshot["quarantinedEvents"]=quarantined
    snapshot["archiveEvidence"]["weeklyWindow"]={"start":str(start),"endExclusive":str(end),"timezone":"America/Chicago"}
    snapshot["archiveEvidence"]["collectorReceipts"]=receipts
    snapshot["archiveEvidence"]["completedListingIds"]=[e["id"] for e in items if e["id"] in completed.events]
    snapshot["archiveEvidence"]["listedEvents"]=[{k:e[k] for k in ("id","name","date","format","players") if k in e} for e in items]
    dump(root/"snapshot.json",snapshot)
    # Existing importer requires fixed chronological split dates; these are chosen before results.
    training=start+timedelta(days=max(1,(end-start).days//2))
    development=end-timedelta(days=1)
    if not start<training<development<date.fromisoformat(as_of): raise ValueError("invalid split")
    dump(root/"plan.json",{"asOf":as_of,"trainingBefore":str(training),"developmentBefore":str(development),
                           "start":str(start),"endExclusive":str(end),"listedEvents":len(items)})
    print(json.dumps({"listedEvents":len(items),"normalizedEvents":len(snapshot["events"]),
                      "excluded":len(snapshot["archiveEvidence"]["excludedEvents"]),"asOf":as_of}))

def summarize(root):
    snapshot=json.loads((root/"snapshot.json").read_text())
    field=json.loads((root/"field.json").read_text())
    plan=json.loads((root/"plan.json").read_text())
    if field.get("regulation")!="M-D" or field.get("observed") is not True or field.get("asOf")!=plan["asOf"]:
        raise ValueError("field is not an attributable validated M-D snapshot")
    events={x["eventId"]:x for x in field["events"]}
    if not events: raise ValueError("no completed standard events")
    top=sum(e["eligibleRows"] for e in events.values())
    teams=[x for values in field["splits"].values() for x in values]
    if not teams: raise ValueError("no legal field teams")
    occurrences=sum(len(t["occurrences"]) for t in teams)
    summary={"schemaVersion":1,"regulation":"M-D","scope":"observed native-validated public top-half sheets; inferred missing Stat Points tagged",
             "window":plan,"source":snapshot["source"],"listedEvents":plan["listedEvents"],
             "standardCompletedEvents":len(events),"standardParticipants":sum(e["players"] for e in events.values()),
             "publishedTopHalfRows":top,"validatedOccurrences":occurrences,"uniqueValidatedBuilds":len(teams),
             "splits":{k:len(v) for k,v in field["splits"].items()},"crossSplitDuplicates":len(field["crossSplitDuplicates"]),
             "rejections":len(field["rejected"]),"eventLedger":field["events"],
             "excludedEvents":snapshot["archiveEvidence"]["excludedEvents"],
             "containsInferredSpreads":field["containsInferredSpreads"],
             "sourceDigest":field["sourceDigest"],
             "sha256":{name:sha256((root/name).read_bytes()).hexdigest() for name in ("snapshot.json","field.json","plan.json")}}
    dump(root/"summary.json",summary)
    print(json.dumps({k:v for k,v in summary.items() if k not in ("eventLedger","excludedEvents","sha256")},ensure_ascii=False))

def main():
    p=argparse.ArgumentParser()
    p.add_argument("output",type=Path)
    p.add_argument("--anchor",type=date.fromisoformat)
    p.add_argument("--weekend",action="store_true")
    p.add_argument("--summarize",action="store_true")
    a=p.parse_args()
    if a.summarize: summarize(a.output)
    else: collect_week(a.output,*window(a.anchor,a.weekend))

if __name__=="__main__": main()
