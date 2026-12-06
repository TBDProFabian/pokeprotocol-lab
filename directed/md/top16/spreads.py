"""Use the current M-D spread table if available; otherwise log coverage."""
import json
import re
import urllib.request
from pathlib import Path
import os

base="https://www.smogon.com/stats"
data={}
scope="unavailable"
for month,reg in [("2026-12","md"),("2026-11","mc")]:
    try:
        directory=f"{base}/{month}/chaos/"
        page=urllib.request.urlopen(directory,timeout=15).read().decode()
        files=re.findall(r'href="([^"]+\.json)"',page)
        match=next((name for level in ("1760","1630","1500","0") for name in files
                    if "champions" in name and "vgc" in name and f"reg{reg}-{level}." in name.lower()),None)
        if not match: continue
        candidate=json.load(urllib.request.urlopen(directory+match,timeout=30))["data"]
        if any(row.get("Spreads") for row in candidate.values()):
            data=candidate
            scope=directory+match
            break
    except (OSError,ValueError,KeyError) as exc:
        print(month,exc)
Path("spread-source.json").write_text(json.dumps(data))
with open(os.environ["GITHUB_ENV"],"a") as env:
    print("SPREAD_SCOPE="+scope,file=env)
