"""Deterministic dex and battle fingerprints, and category diffs across releases."""
import argparse
import hashlib
import json
from pathlib import Path


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def file_digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def dex_records(dex):
    categories = {}
    for category in ("species", "moves", "abilities", "items", "natures"):
        records = categories[category] = {}
        for row in dex[category]:
            ident = row["id"]
            if ident in records:
                raise ValueError(f"duplicate {category} record: {ident}")
            sets = ("learnset", "megas") if category == "species" else ("flags",) if category == "moves" else ()
            records[ident] = {k: sorted(v) if k in sets else v for k, v in row.items()}
    categories["typeChart"] = dex["typeChart"]
    categories["learnsets"] = {ident: row["learnset"] for ident, row in categories["species"].items()}
    categories["megaRoutes"] = {
        f"{item}:{base}": target for item, row in categories["items"].items()
        for base, target in (row.get("megaStone") or {}).items()
    }
    return categories


def dex_manifest(dex):
    records = dex_records(dex)
    return {"schema": "pokeprotocol.dex-manifest.v1", "format": dex["meta"]["format"],
            "exportPins": dex["meta"]["pins"],
            "categories": {k: {"records": len(v), "sha256": digest(v)} for k, v in records.items()}}


def compare_dex(before, after):
    a, b = dex_records(before), dex_records(after)
    changes = {}
    for category, old in a.items():
        new = b[category]
        changes[category] = {
            "added": sorted(new.keys() - old.keys()),
            "removed": sorted(old.keys() - new.keys()),
            "changed": sorted(key for key in old.keys() & new.keys() if old[key] != new[key]),
        }
    return {"from": dex_manifest(before), "to": dex_manifest(after), "changes": changes}


def battle_manifest(contract, engine):
    audited_paths = ("src/engine/battle.ts", "src/engine/pins.ts", "src/engine/view.ts",
                     "scripts/md_choice_audit.ts", "scripts/md_native_audit.ts", "scripts/md_mechanics_audit.ts")
    return {"schema": "pokeprotocol.battle-manifest.v1", "format": contract["format"],
            "enginePins": contract["engine"], "seedFieldSha256": file_digest(contract["seedField"]),
            "files": {name: file_digest(engine/name) for name in audited_paths}}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("dex", type=Path)
    p.add_argument("--compare", type=Path, help="later dex, retaining both format labels")
    args = p.parse_args()
    dex = json.loads(args.dex.read_bytes())
    result = compare_dex(dex, json.loads(args.compare.read_bytes())) if args.compare else dex_manifest(dex)
    print(json.dumps(result, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
