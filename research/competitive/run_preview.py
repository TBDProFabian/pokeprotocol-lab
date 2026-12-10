"""Launch a bounded local preview study using an existing pinned engine."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from .paired import evaluate, freeze
from .replays import FORMAT, digest, read_only_output, require

ROOT = Path(__file__).resolve().parents[2]
RUNNER = Path(__file__).with_name("preview-study.ts")


def synthetic_field():
    raw = json.loads((ROOT/"data/md/synthetic-seeds.json").read_text())
    assert raw["format"] == FORMAT and raw["regulation"] == "M-D" and not raw["observed"]
    rows = [{"id": r["id"], "eventId": "synthetic-"+r["id"], "date": raw["created"],
             "buildId": digest(r["sets"]), "sets": r["sets"]} for r in raw["teams"] if r["holdout"]]
    return {"format": FORMAT, "regulation": "M-D", "observed": False,
            "splits": {"training": [], "development": rows, "holdout": []}}


def revision(path):
    return subprocess.check_output(["git", "-C", str(path), "rev-parse", "HEAD"], text=True).strip()


def run(engine, output, team, model=None):
    contract = json.loads((ROOT/"data/md/migration-contract.json").read_text())
    require({"lab": revision(engine), "showdown": revision(engine/"vendor/pokemon-showdown"),
             "calc": revision(engine/"vendor/damage-calc")} == contract["engine"], "engine commit mismatch")
    installed_dex = (engine/"data/dex.json").read_bytes()
    require(installed_dex == (ROOT/contract["dex"]).read_bytes(), "installed dex differs from the contract")
    # Pin actual overlay bytes as well as checked-out commits.
    sources = [p for p in (engine/"src/engine").rglob("*.ts") if p.is_file()]
    source_hashes = {str(p.relative_to(engine)): sha256(p.read_bytes()).hexdigest() for p in sorted(sources)}
    # Bind emitted policy-scoring dependencies; engine checkout IDs alone do not identify overlays.
    for directory in ("vendor/damage-calc/calc/dist", "vendor/pokemon-showdown/dist/sim"):
        files = sorted((engine/directory).rglob("*.js"))
        require(bool(files), "engine vendor was not built")
        for path in files:
            source_hashes[str(path.relative_to(engine))] = sha256(path.read_bytes()).hexdigest()
    baseline = digest({"engine": contract["engine"], "dex": sha256(installed_dex).hexdigest(),
                       "sources": source_hashes, "team": sha256(team.read_bytes()).hexdigest(),
                       "runner": sha256(RUNNER.read_bytes()).hexdigest()})
    candidate = digest({"baseline": baseline, "rule": "public-stab-exposure-v1",
                        "prior": sha256(model.read_bytes()).hexdigest() if model else None})
    field = synthetic_field()
    study = freeze(field, {
        "split": "development", "seeds": ["s0", "s1"],
        "policy_sha256": {"control": baseline, "candidate": candidate, "aa": baseline},
        "thresholds": {"minimum_delta": .03, "minimum_events": 8, "max_p95_ms": 100},
    })
    output.mkdir()
    read_only_output(output/"engine.json", {"engine": contract["engine"], "source_hashes": source_hashes,
                     "node": subprocess.check_output(["node","--version"], text=True).strip(),
                     "model": str(model) if model else None})
    read_only_output(output/"field.json", field)
    read_only_output(output/"study.json", study)
    with TemporaryDirectory() as directory:
        isolated = Path(directory)
        (isolated/"src").symlink_to(engine/"src", target_is_directory=True)
        # TypeScript resolves imports relative to its source path without installing any dependencies.
        (isolated/"scripts").mkdir()
        script = isolated/"scripts"/RUNNER.name
        shutil.copyfile(RUNNER, script)
        command = ["node", str(script), str(output/"study.json"), digest(study), str(output/"field.json"),
                   str(team), str(output/"battles.jsonl")]
        if model:
            command.append(str(model))
        subprocess.run(command, check=True, cwd=engine)
    outcomes = [json.loads(line) for line in (output/"battles.jsonl").read_text().splitlines()]
    comparison = evaluate(study, outcomes)
    comparison["changed_candidate_leads"] = sum(row["selection"]["selected"][:2] != row["selection"]["baseline"][:2]
                                                 for row in outcomes if row["variant"] == "candidate")
    comparison["commander_activations"] = {
        variant: sum(row["commanderActivated"] for row in outcomes if row["variant"] == variant)
        for variant in ("control","candidate","aa")
    }
    read_only_output(output/"comparison.json", comparison)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("engine", type=Path, help="existing, built M-D Champions Lab path")
    parser.add_argument("output", type=Path, help="new directory for immutable evidence")
    parser.add_argument("--team", type=Path, default=ROOT/"arena/commander-control.txt")
    parser.add_argument("--model", type=Path, help="optional replay-derived lead-prior JSON")
    args = parser.parse_args()
    run(args.engine.resolve(), args.output.resolve(), args.team.resolve(), args.model.resolve() if args.model else None)


if __name__ == "__main__":
    main()
