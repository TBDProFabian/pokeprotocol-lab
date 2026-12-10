#!/usr/bin/env python3
"""Build the pinned offline M-D engine in a fresh repository checkout."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

CONTRACT = Path("data/md/migration-contract.json")
LAB = Path("champions-lab")
VENDOR = LAB / "vendor"
CALC = VENDOR / "damage-calc"
REPORT = Path("reports/md/offline-setup.json")

REPOS = {
    "lab": ("https://github.com/joshuamatalon/champions-lab.git", LAB),
    "calc": ("https://github.com/smogon/damage-calc.git", CALC),
    "showdown": ("https://github.com/smogon/pokemon-showdown.git", VENDOR / "pokemon-showdown"),
}


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def configure_pins(source, contract):
    """Replace only the expected upstream M-C defaults."""
    replacements = (
        ("524413e8415fe179781e9bbcc7c79a85543b3409", contract["engine"]["showdown"]),
        ("2026-09-10", "2026-12-02"),
        ("gen9championsvgc2026regmc", contract["format"]),
        ("Reg M-C", "Reg M-D"),
        ("e7fd7e59f3eef7ea42fba3c8b83261cb4a14109d", contract["engine"]["calc"]),
        ("2026-09-11", "2026-11-29"),
    )
    for old, new in replacements:
        if old not in source:
            raise ValueError(f"Unexpected upstream pins: missing {old}")
        source = source.replace(old, new)
    return source


def source_hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def prepare():
    if LAB.exists():
        raise ValueError("Offline setup needs a fresh checkout without champions-lab/")
    contract = load(CONTRACT)
    verified_dex = load(Path(contract["dexValidation"]))
    if (contract["regulation"] != "M-D" or verified_dex["status"] != "passed" or
            verified_dex["format"] != contract["format"] or
            verified_dex["showdownCommit"] != contract["engine"]["showdown"]):
        raise ValueError("Dex validation does not match the pinned M-D contract")

    for name in ("lab", "calc"):
        url, path = REPOS[name]
        run("git", "clone", url, str(path))
        run("git", "-C", str(path), "checkout", "--detach", contract["engine"][name])

    pins = LAB / "src/engine/pins.ts"
    pins.write_text(configure_pins(pins.read_text(encoding="utf-8"), contract), encoding="utf-8")
    run("npm", "ci", "--no-audit", "--no-fund", cwd=LAB)
    run("npm", "install", "--ignore-scripts", "--no-audit", "--no-fund", cwd=CALC)
    run("npm", "run", "vendor", cwd=LAB)

    revisions = {name: output("git", "-C", str(path), "rev-parse", "HEAD")
                 for name, (_, path) in REPOS.items()}
    if revisions != contract["engine"]:
        raise ValueError("Installed revisions differ from migration-contract.json")

    shutil.copyfile(contract["dex"], LAB / "data/dex.json")
    (LAB / "data/field.json").unlink(missing_ok=True)
    run(sys.executable, "scripts/install_weather_preview.py", "--manifest", "reports/md/weather-preview.json")
    run(sys.executable, "scripts/md_patch_policy.py", str(LAB))
    # Migration stage runners install their own audit scripts.
    for name in ("md_coevolve.ts", "md_roster_search.ts"):
        shutil.copyfile(Path("scripts") / name, LAB / "scripts" / name)

    locks = sorted(p for p in (
        LAB / "package-lock.json", CALC / "package-lock.json", CALC / "calc/package-lock.json",
        VENDOR / "pokemon-showdown/package-lock.json",
    ) if p.is_file())
    manifest = {
        "schemaVersion": 1,
        "engine": revisions,
        "format": contract["format"],
        "runtime": {
            "node": output("node", "--version"),
            "npm": output("npm", "--version"),
            "python": sys.version.split()[0],
        },
        "sha256": {str(path): source_hash(path) for path in [
            CONTRACT, Path(contract["dex"]), pins, *locks,
        ]},
    }
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(manifest, sort_keys=True, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    prepare()
