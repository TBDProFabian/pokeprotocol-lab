#!/usr/bin/env bash
set -euo pipefail
repo=$(pwd)
source=$(realpath "$1")
field=$(realpath "$2")
out=$(realpath -m "$3")
research="$repo/research/md/persistent-evolution"
mkdir -p "$out"
cp research/md/population-010/{pairs.mjs,robustness.ts,round-robin.ts,resume.ts} champions-lab/scripts/
cp "$research/core.mjs" champions-lab/scripts/
export LAB_NO_FASTPATH=1 POKEPROTOCOL_BATTLE_EVIDENCE=1
if [[ ${ROUND_ONLY:-0} == 1 ]]; then
  (cd champions-lab && node scripts/round-robin.ts "$field" "$out/round" "${PAIR_START:?}" "${PAIR_COUNT:?}")
  exit
fi
(cd champions-lab && node scripts/resume.ts "$source" "$field" "$repo" "$out/campaigns")
for track in directed-commander discovery-competitive discovery-exploration; do
  bundle="$out/campaigns/$track"
  sha=$(python3 "$research/checkpoint_bundle.py" seal "$bundle")
  python3 "$research/operate.py" "$bundle" --sha256 "$sha" --steps 2 --report "$out/campaigns/$track-status.json"
done
(cd champions-lab && node scripts/robustness.ts "$field" "$out/campaigns" "$repo" "$out/robustness.json")
