#!/usr/bin/env bash
set -euo pipefail
repo=$(pwd)
root=$(realpath "$1")
out=$(realpath -m "$2")
research="$repo/research/md/persistent-evolution"
archive_sha=ca6ff0c864715a8780378bfd0dd4d45a09c9f1790efc0a3c2725e694bdf5558a
mkdir -p "$out"
printf '%s  %s\n' "$archive_sha" "$root" | sha256sum -c -
python - "$root" "$out/raw" <<'PY'
import pathlib, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    for item in archive.infolist():
        name = pathlib.PurePosixPath(item.filename.replace("\\", "/"))
        assert not name.is_absolute() and name.parts[0] == "limitless-md" and ".." not in name.parts
        output = pathlib.Path(sys.argv[2]).joinpath(*name.parts)
        if item.is_dir():
            output.mkdir(parents=True, exist_ok=True)
        elif name.suffix:
            output.parent.mkdir(parents=True, exist_ok=True)
            with output.open("xb") as target:
                target.write(archive.read(item))
PY
python "$research/collect_limitless.py" "$out/raw/limitless-md" --verify-partial "$out/normalized.json" --rebuild
cp "$research"/{core.mjs,tournament-source.mjs,import-tournaments.ts} champions-lab/scripts/
cp research/shared/discovery_usage_gate.ts champions-lab/scripts/
cp research/md/observed-009/{compare.ts,prepare.ts} champions-lab/scripts/
(
 cd champions-lab
 node scripts/import-tournaments.ts "$out/normalized.json" "$out/field.json" 2026-12-11 2026-12-07 2026-12-09
 node scripts/prepare.ts "$out/field.json" "$repo" "$out/campaigns"
)
for track in directed-commander discovery-competitive discovery-exploration; do
 bundle="$out/campaigns/$track"
 sha=$(python "$research/checkpoint_bundle.py" seal "$bundle")
 python "$research/operate.py" "$bundle" --sha256 "$sha" --steps 3 --report "$out/campaigns/$track-status.json"
done
(
 cd champions-lab
 export LAB_NO_FASTPATH=1 POKEPROTOCOL_BATTLE_EVIDENCE=1
 for mode in baseline corviknight frozen; do
   node scripts/compare.ts "$out/field.json" "$repo" "$out/$mode.json" "$mode" "$out/campaigns"
 done
)
