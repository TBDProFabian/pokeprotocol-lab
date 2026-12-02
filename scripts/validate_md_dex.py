#!/usr/bin/env python3
"""Verify the pinned M-D full dex export against the release delta. No simulator certification."""
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
delta = json.loads((root / "release-delta.json").read_text())
dex = json.loads((root / "dex.json").read_text())
def require(condition, reason):
    if not condition:
        raise SystemExit("M-D DEX VALIDATION FAILED: " + reason)
def by_id(key):
    records = dex[key]
    mapped = {x["id"]: x for x in records}
    require(len(mapped) == len(records), f"duplicate {key} ids")
    return mapped
def ident(name):
    return "".join(c for c in name.lower() if c.isascii() and c.isalnum())
require(dex["meta"]["format"] == delta["format"], "wrong format")
require(dex["meta"]["pins"]["showdown"]["commit"] == delta["sources"]["showdownCommit"], "wrong engine pin")
# The exporter can emit identical canonical records for aliases. Only collapse exact
# duplicates; any different definition for an ID remains a hard failure.
unique = {}
duplicates = []
for record in dex["species"]:
    ident_key = record["id"]
    if ident_key in unique:
        existing = unique[ident_key]
        if existing != record:
            # Showdown Greninjite explicitly maps both Greninja and Greninja-Bond
            # to Greninja-Mega. Keep canonical Mega data; base records retain
            # their own learnsets and eligibility. Never generalize to other IDs.
            require(ident_key == "greninjamega", "conflicting duplicate species " + ident_key)
            require({existing.get("baseId"), record.get("baseId")} == {"greninja", "greninjabond"}, "unexpected Greninja parent mapping")
            require({k:v for k,v in existing.items() if k not in ("baseId","learnset")} ==
                    {k:v for k,v in record.items() if k not in ("baseId","learnset")}, "conflicting Mega Greninja mechanics")
            require(existing.get("megaStone") == "greninjite", "wrong Greninja stone")
            canonical = existing if existing["baseId"] == "greninja" else record
            unique[ident_key] = {**canonical, "baseIds": ["greninja", "greninjabond"]}
        duplicates.append(ident_key)
    else:
        unique[ident_key] = record
dex["species"] = list(unique.values())
dex["meta"]["counts"].update(
    species=len(unique),
    baseSpecies=sum(not x.get("isMega") and not x.get("battleOnly") for x in unique.values()),
    megas=sum(bool(x.get("isMega")) for x in unique.values()),
    battleOnly=sum(bool(x.get("battleOnly")) for x in unique.values()),
)
species, moves, items, abilities = [by_id(k) for k in ("species", "moves", "items", "abilities")]
for entry in delta["species"]:
    require(entry["id"] in species, "missing species " + entry["id"])
    actual = species[entry["id"]]
    require(actual["baseStats"] == entry["baseStats"], "stat mismatch " + entry["id"])
    require(actual["types"] == entry["types"], "type mismatch " + entry["id"])
    require(actual["abilities"] == entry["abilities"], "ability mismatch " + entry["id"])
    require(bool(actual["learnset"]), "missing validated moves " + entry["id"])
    if entry["mega"]:
        require(actual.get("isMega"), "missing Mega status " + entry["id"])
        require(actual["megaStone"] == ident(entry["requiredItem"]), "stone mismatch " + entry["id"])
for entry in delta["items"]:
    require(ident(entry["name"]) in items, "missing item " + entry["name"])
for name in delta["newMoves"]:
    require(ident(name) in moves, "missing move " + name)
for name in delta["newAbilities"]:
    require(ident(name) in abilities, "missing ability " + name)
for change in delta["moveChanges"]:
    move = moves[ident(change["name"])]
    require(move["accuracy"] == change["accuracy"]["new"], "wrong accuracy " + change["name"])
    if "flinchChance" in change:
        require(move["secondary"]["chance"] == change["flinchChance"]["new"], "wrong flinch chance")
for move, names in delta["learnsetAdditions"].items():
    for name in names:
        require(ident(name) in species and ident(move) in species[ident(name)]["learnset"], f"{name} missing {move}")
require(len(species) > 390 and len(items) > 160 and len(moves) > 500, "unexpectedly small full export")
report = {"status":"passed","scope":"full M-D dex export and release-delta checks only",
          "format":delta["format"],"showdownCommit":delta["sources"]["showdownCommit"],
          "counts":dex["meta"]["counts"],"spiritombPsychUp": "psychup" in species.get("spiritomb",{}).get("learnset",[]),
          "simulationCertified":False,"observedFieldTeams":0,"canonicalAliasDuplicatesCollapsed":duplicates}
(root / "dex.json").write_text(json.dumps(dex, separators=(",", ":")) + "\n")
(root / "dex-validation.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
