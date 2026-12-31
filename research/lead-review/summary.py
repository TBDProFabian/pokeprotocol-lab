"""Run python summary.py from a folder containing each original artifact as RUN_ID.zip."""
from pathlib import Path
from collections import Counter
from zipfile import ZipFile
import hashlib, json

if not __debug__:
    raise RuntimeError("Verification requires assertions")

archives = {}
for run, digest in {
    52867237115: "ea97007cb93d88458fd8c6557a3a3cf5b5f6586f8be26301e627d858802bdc45",
    52919922744: "6ecaa4a159f70117ee7828ff7be8817d63358383d7a3a63d41eeabffe1b0a4ff",
    52920317863: "16e7af417b63e24934e6dd6133f7a4eff0ce097a3389417bcfa55f3878d15554",
    52928299726: "403fd40141310386a82fe11d42689ecc969b5dee7a1357b9d55145041abc9374",
    52928368897: "8c09ef6cc5129401198597bbf0ae1ac3e814edc4f884ff7be93944595a513763",
    52935806055: "36e0f7b9eb4f36e0061272fa13c944345ccc7f5920a942cc8cb064d01146db50",
    52944279127: "29900978cda2b98039015d6cece07afeced8e6c7e3393e0d01d1715621696ca6",
    52953237295: "e21a08db3d8282b8c91d88fcd368c79c322f67377f21dac911da24412d6e0f00",
}.items():
    path = Path(f"{run}.zip")
    assert hashlib.sha256(path.read_bytes()).hexdigest() == digest, run
    archives[run] = ZipFile(path)

def read(run, filename):
    prefix = "panel/" if run >= 52928299726 else ""
    return archives[run].read(prefix + filename)

def rows(run, name, size):
    values = list(map(json.loads, read(run, name + ".jsonl").splitlines()))
    assert len(values) == size
    return values

for filename in ("generation-teams.json", "field.json"):
    assert len({read(i, filename) for i in archives}) == 1
for filename in ("probe-field.json", "quarantine.json"):
    assert len({read(i, filename) for i in archives if i >= 52928299726}) == 1
assert json.loads(read(52953237295, "quarantine.json"))["excluded"] == [7,68]
field = json.loads(read(52953237295, "field.json"))["field"]["test"]
assert len(field) == 68
teams = ["g1_4","g1_0","g1_1"]
results = {}

def add(team, panel, k, side, original, opening, both):
    key = (team, panel, k, side)
    assert key not in results and all(type(v) is bool for v in (original, opening, both))
    results[key] = (original, opening, both)

def index(records):
    d = {(x["name"], x["seed"]):x for x in records}
    assert len(d) == len(records)
    return d

# Use one pair per roster from the old 200-seed panel, matching the secondary teams.
old = index(rows(52867237115,"comparison",400))
shadow = index(rows(52919922744,"shadow",400))
paired = index(rows(52920317863,"paired-turn2",400))
assert old.keys() == shadow.keys() == paired.keys()
changes = 0
for key,x in paired.items():
    y,z = old[key],shadow[key]
    assert x["win"] == z["win"] == y["on"] and x["foe"] == z["foe"] == y["foe"]
    v = x["reference"]
    assert v == z["observation"]
    if v["base"] != v["ranked"][0]:
        changes += 1
    else:
        assert x["trial"] == x["win"]
    i = int(x["seed"].split("|")[-1])
    if x["name"] == "g1_4" and i < 136:
        assert field[i//2]["id"] == x["foe"]
        add("g1_4", "weekend", i//2, i%2, y["off"], x["win"], x["trial"])
assert changes == 72

lead = {x["seed"]:x for x in rows(52928299726,"probe",170)}
assert len(lead)==170
baseline = index(rows(52928368897,"transfer",340))
for x in rows(52944279127,"challenger-off",170):
    baseline["g1_4",x["seed"]] = x
for key,x in index(rows(52935806055,"active-transfer",510)).items():
    y = baseline[key]
    assert x["k"] == y["k"]
    if x["name"] == "g1_4":
        z = lead[x["seed"]]
        assert all(z[a] == x[b] for a,b in (("own","own"),("opp","opp"),("active","win"),("choice","opening")))
        assert x["base"] == y["choice"]
    if x["base"] == x["opening"]:
        assert all(x[a] == y[a] for a in ("reference","win","trial"))
    add(x["name"],"archive",x["k"],int(x["seed"].split("|")[-1]),y["win"],x["win"],x["trial"])

for run,file,size,panel in [(52944279127,"factorial",510,"repeat"),(52953237295,"cross-panel",272,"weekend")]:
    for x in rows(run,file,size):
        k = x["k"]
        side = int(x["seed"].split("|")[-1]) % 2
        if panel == "weekend":
            assert x["foe"] == field[k]["id"] and x["seed"] == f"master-md-v1|froslass|holdout|{2*k+side}"
        else:
            assert x["seed"] == f"factorial-v2|{k}|{side}"
        u,v = x["off"],x["on"]
        assert u["own"] == v["own"] and u["opp"] == v["opp"] and u["choice"] == v["base"]
        if u["choice"] == v["choice"]:
            assert u == v
        add(x["name"],panel,k,side,u["win"],v["win"],v["trial"])

assert set(results) == {(n,p,k,s) for n in teams for p in ("archive","repeat","weekend")
                        for k in (range(68) if p=="weekend" else set(range(87))-{7,68}) for s in (0,1)}
for group in ("weekend","all"):
    for name in teams:
        games = [(("weekend" if p=="weekend" else "archive", k), v)
                 for (n,p,k,s),v in results.items() if n==name and group in ("all",p)]
        print(group,name,len(games),"wins",*[sum(g[i] for _,g in games) for i in range(3)])
        for i,label in enumerate(("opening","second turn")):
            delta = Counter()
            for roster,g in games:
                delta[roster] += g[i+1]-g[i]
            print(label,"rescued",sum(g[i+1] and not g[i] for _,g in games),
                  "lost",sum(g[i] and not g[i+1] for _,g in games),
                  "roster deltas",dict(sorted(Counter(delta.values()).items())))
