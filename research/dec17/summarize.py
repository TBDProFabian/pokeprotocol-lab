"""Summarize a completed Dec 17 screen. Run with the path to games.json."""
import collections
import json
import sys
from pathlib import Path

# Preselected before the check results. Keep the first unseen six and display
# name, excluding names and rosters in the five source events' detailed sheets.
UNSEEN = set(["2647-1","2647-2","2647-3","2647-4","2647-5","2647-8","2651-1","2651-2","2651-3","2651-4","2651-5","2651-6","2651-7","2692-1","2692-2","2692-3","2692-4","2692-5","2692-6","2692-7","2692-8","2610-2","2610-4","2610-5","2612-3","2612-4","2612-6","2612-7","2612-8","2614-1","2614-2","2614-3","2614-5","2614-8"])
rows = json.loads(Path(sys.argv[1]).read_text())
assert len(rows) == 1024
assert len({(r["name"], r["seed"]) for r in rows}) == len(rows)
for stage, n in [("screen", 64), ("check", 96), ("unseen", 68)]:
    data = [r for r in rows if r["stage"] == stage or (
        stage == "unseen" and r["stage"] == "check"
        and r["seed"].removeprefix("md-dec17-").rsplit("-", 1)[0] in UNSEEN)]
    for name in dict.fromkeys(r["name"] for r in data):
        subset = [r for r in data if r["name"] == name]
        assert len(subset) == n
        ref = "baseline" if name in ("timing", "baseline") else "control"
        base = {r["seed"]: r for r in data if r["name"] == ref}
        leads = collections.Counter(r["lead"] for r in subset)
        delta = [int(r["win"]) - int(base[r["seed"]]["win"]) for r in subset]
        changed = sum(r["lead"] != base[r["seed"]]["lead"] for r in subset)
        print(stage, name, sum(r["win"] for r in subset), "/", n,
              "gains", delta.count(1), "losses", delta.count(-1),
              "different leads", changed, "top", leads.most_common(2))
