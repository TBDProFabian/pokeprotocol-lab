#!/usr/bin/env bash
# Offline staging only. Run from the repository root after the pinned M-D gates.
set -euo pipefail
unset ARENA_RUN_CLIENT ARENA_RUN_TRIAL ARENA_PRIVATE_SESSION ARENA_SUPERVISED ARENA_BOT_TOKEN ARENA_CHIMERA_TOKEN
test -d champions-lab/scripts
test -f reports/md/gate-battle.json
for file in state-adapter live-client supervised-trial test-adapter test-full-protocol test-live-client test-supervised-trial; do
  cp "arena/$file.ts" "champions-lab/scripts/arena_${file//-/_}.ts"
done
cp arena/owner-state.mjs champions-lab/scripts/
(
  cd champions-lab
  npm install --no-save --package-lock=false --ignore-scripts --no-audit --no-fund ws@8.18.3
  node scripts/arena_test_adapter.ts
  node scripts/arena_test_full_protocol.ts
  node scripts/arena_test_live_client.ts
  node scripts/arena_test_supervised_trial.ts
)
python -B -m unittest discover -s research/shadow -p 'test_*.py' -v
