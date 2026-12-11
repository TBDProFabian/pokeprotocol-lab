#!/usr/bin/env bash
set -euo pipefail
repo=$(pwd)
output=$(realpath -m "${1:?Choose a durable output directory}")
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
tar -xzf audit/011/sustained-checkpoints.tar.gz -C "$scratch"
cp research/md/intelligence-012/{policy.mjs,proposals.mjs,screen.ts,bench.ts} champions-lab/scripts/
cp research/md/persistent-evolution/core.mjs research/shared/discovery_usage_gate.ts champions-lab/scripts/
(
 cd champions-lab
 export LAB_NO_FASTPATH=1 POKEPROTOCOL_BATTLE_EVIDENCE=1
 node scripts/screen.ts "$repo" "$scratch" "$output" "$repo/reports/md/migration-certification.json" "${SCREEN_GAME_CAP:-240}"
 node scripts/bench.ts "$output"
)
