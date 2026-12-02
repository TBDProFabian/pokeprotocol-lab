#!/usr/bin/env python3
"""Experimental MD compatibility overlay on the pinned calc. No blanket certification."""
import hashlib,json,re,sys
from pathlib import Path
root=Path(sys.argv[1])
release=json.loads(Path("data/md/release-delta.json").read_text())
dex=json.loads(Path("data/md/dex.json").read_text())
src=root/"calc/src"
manifest={}
def replace(s,old,new):
    if s.count(old)!=1: raise RuntimeError(f"expected one source anchor: {old!r}, got {s.count(old)}")
    return s.replace(old,new,1)
def edit(rel,fn):
    p=src/rel;s=p.read_text();t=fn(s)
    manifest[rel]={"before":hashlib.sha256(s.encode()).hexdigest(),"after":hashlib.sha256(t.encode()).hexdigest()}
    p.write_text(t)
def add_list(s,anchor,names):
    start=s.index(anchor)+len(anchor);end=s.index("\n]",start)
    existing=s[start:end]
    missing=[n for n in names if json.dumps(n) not in existing and "'"+n.replace("'","\\'")+"'" not in existing]
    return s[:end]+"\n"+ "".join("  "+json.dumps(n)+",\n" for n in missing).rstrip("\n")+s[end:] if missing else s
new_ids={x["id"] for x in release["species"]}
records=[s for s in dex["species"] if s["id"] in new_ids]
def species(s):
    s=add_list(s,"const CHAMPIONS_LIST = [",[x["name"] for x in records])
    # Correct the new Mega ability entries; all additions have general-gen records.
    anchor="const CHAMPIONS_PATCH: {[name: string]: DeepPartial<SpeciesData>} = {"
    overrides={}
    for x in records:
        b=x["baseStats"]
        overrides[x["name"]]={"types":x["types"],"bs":dict(zip(("hp","at","df","sa","sd","sp"),(b[k] for k in ("hp","atk","def","spa","spd","spe")))),"abilities":{"0":x["abilities"]["0"]}}
    return replace(s,anchor,anchor+"\n  "+",\n  ".join(json.dumps(k)+": "+json.dumps(v) for k,v in overrides.items())+",")
def moves(s):
    names=[n for n in release["newMoves"] if n!="Doodle"]
    s=add_list(s,"const CHAMPIONS_LIST = [",names)
    anchor="const CHAMPIONS_PATCH: {[name: string]: DeepPartial<MoveData>} = {"
    # Doodle is absent from the general calc list; define explicitly in the overlay.
    lookup={x["name"]:x for x in dex["moves"]}
    overrides={n:{"bp":lookup[n]["basePower"],"type":lookup[n]["type"],"category":lookup[n]["category"]} for n in release["newMoves"]}
    return replace(s,anchor,anchor+"\n  "+",\n  ".join(json.dumps(k)+": "+json.dumps(v) for k,v in overrides.items())+",")
edit("data/species.ts",species)
edit("data/moves.ts",moves)
edit("data/items.ts",lambda s:add_list(s,"const CHAMPIONS = [",[x["name"] for x in release["items"]]))
edit("data/abilities.ts",lambda s:add_list(s,"const CHAMPIONS = [",release["newAbilities"]))
def mechanics(s):
    s=replace(s,"case 'Eruption':\n  case 'Water Spout':","case 'Dragon Energy':\n  case 'Eruption':\n  case 'Water Spout':")
    s=replace(s,"case 'Hard Press':","case 'Crush Grip': {\n    const scaledHP = Math.floor(defender.curHP() * 4096 / defender.maxHP());\n    basePower = Math.floor(Math.floor((120 * 100 * scaledHP + 2047) / 4096) / 100) || 1;\n    desc.moveBP = basePower;\n    break;\n  }\n  case 'Hard Press':")
    s=replace(s,"  const bpMods = [];","  const bpMods = [];\n  if (attacker.hasAbility('Toxic Boost') && attacker.hasStatus('psn', 'tox') && move.category === 'Physical') {\n    bpMods.push(8192); desc.attackerAbility = attacker.ability;\n  }")
    s=replace(s,"  const atMods = [];","  const atMods = [];\n  if (attacker.hasAbility(\"Dragon's Maw\") && move.hasType('Dragon')) { atMods.push(6144); desc.attackerAbility = attacker.ability; }\n  if (attacker.hasAbility('Transistor') && move.hasType('Electric')) { atMods.push(5325); desc.attackerAbility = attacker.ability; }\n  if ((attacker.hasItem('Choice Band') && move.category === 'Physical') || (attacker.hasItem('Choice Specs') && move.category === 'Special')) { atMods.push(6144); desc.attackerItem = attacker.item; }")
    s=replace(s,"  const dfMods = [];","  const dfMods = [];\n  if (defender.hasItem('Assault Vest') && !hitsPhysical) { dfMods.push(6144); desc.defenderItem = defender.item; }")
    s=replace(s,"defender.hasAbility('Dry Skin', 'Water Absorb')","defender.hasAbility('Dry Skin', 'Water Absorb', 'Storm Drain')")
    return s
edit("mechanics/champions.ts",mechanics)
out=Path("reports/md");out.mkdir(parents=True,exist_ok=True)
(out/"calc-overlay.json").write_text(json.dumps({"scope":"experimental first-pass data and selected damage mechanics; oracle required","files":manifest},indent=2))
