#!/usr/bin/env bash
set -euo pipefail
root=$(pwd)
evidence="$root/reports/operational"
mkdir -p "$evidence"
cp arena/{owner-state.mjs,test-supervised-trial.ts} champions-lab/scripts/
for pair in state-adapter:state_adapter live-client:live_client supervised-trial:supervised_trial test-adapter:test_adapter test-full-protocol:test_full_protocol test-live-client:test_live_client; do
  cp "arena/${pair%:*}.ts" "champions-lab/scripts/arena_${pair#*:}.ts"
done
(
  cd champions-lab
  transport=$(mktemp -d)
  trap 'rm -rf "$transport"' EXIT
  npm install --prefix "$transport" --no-save --package-lock=false --ignore-scripts --no-audit --no-fund ws@8.18.3
  if [[ ! -d node_modules/ws ]]; then cp -a "$transport/node_modules/ws" node_modules/ws; fi
  for script in arena_test_adapter arena_test_full_protocol arena_test_live_client test-supervised-trial; do
    node "scripts/$script.ts" > "$evidence/$script.log"
  done
)
research="$root/research/md/persistent-evolution"
scratch=$(mktemp -d "$evidence/checkpoints.XXXXXX")
node "$research/smoke-fixture.mjs" data/md/synthetic-seeds.json "$scratch/inputs"
cp "$research"/{core.mjs,tournament-source.mjs,import-tournaments.ts} champions-lab/scripts/
(cd champions-lab && node scripts/import-tournaments.ts "$scratch/inputs/snapshot.json" "$scratch/inputs/field.json" 2026-12-09 2026-12-05 2026-12-07)
for track in discovery-exploration directed-commander directed-alternative; do
  mkdir "$scratch/$track"
  cp "$scratch/inputs"/{field,usage}.json "$scratch/$track/"
  name=$track; [[ "$track" != discovery-exploration ]] || name=config
  cp "$scratch/inputs/$name.json" "$scratch/$track/config.json"
  sha=$(python "$research/checkpoint_bundle.py" seal "$scratch/$track")
  python "$research/operate.py" "$scratch/$track" --sha256 "$sha" --report "$scratch/$track-first.json"
  next=$(jq -er .directory "$scratch/$track-first.json")
  sha=$(jq -er .manifest_sha256 "$scratch/$track-first.json")
  python "$research/operate.py" "$next" --sha256 "$sha" --steps 4 --report "$scratch/$track-final.json"
  jq -e '.sequence == 2 and .phase == "review"' "$scratch/$track-final.json"
done
