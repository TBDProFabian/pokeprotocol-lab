# Offline opponent memory v1

From the repository root, use a local, immutable extraction of one completed supervised artifact per import. Supply its numeric Actions run and artifact IDs. Use a dedicated private ledger outside the extraction and repository. Run one writer at a time.

```sh
python arena/opponent_memory.py "$ledger" import "$directory" "$run_id" "$artifact_id"
python arena/opponent_memory.py "$ledger" query "$fingerprint" --trainer Reina --team "$team_hash"
python arena/opponent_memory.py "$ledger" query "$fingerprint" --aggregate
```

The directory must contain events.jsonl and receipt.json. IDs are operator assertions. The run's packed team SHA-256 is the team version. The tool validates its syntax and trainer/profile/fixture mapping, without repacking teams or authenticating source claims. Reina corresponds to Zhu Li and Kaede to Zhu Li ZhuLChimera. Use the full ots-v1: digest from the terminal observation. Explicit aggregate queries pool trainers and versions and expose counts only. An absent ledger or unseen valid digest returns zero samples and empty counts.

## Reading evidence

Import prints the current unique eligible room count and exclusions. A successful write can include only diagnostics. Inspect exclusions before use. The checkpoint contains sorted, deduplicated source records with an integrity checksum. Only use checkpoints created by this tool in a trusted local directory. The checksum catches accidental corruption and provides no authentication. Atomic replacement prevents half-written updates. Source files are read only.

* Invalid files, unknown schemas or inconsistent run envelopes exclude the entire artifact and retain source IDs and a fixed reason only. The importer expects the writer's final newline, matching summary, connection endings, numeric public room suffixes and terminal count. Non-terminal controls are checked for recognized structure and discarded. Local submissions establish no acknowledgement or execution.
* Valid uncertain records retain public data with reasons. Pre-mode receipts, missing outcomes or observations, unknown outcomes, reconnects, missing side/preview, incomplete leads, truncation and no observed moves are diagnostic only. Ties count separately. Coverage checks cannot establish that every protocol message arrived. Missing fingerprints on otherwise eligible v1 records never match a roster query.
* Classification is recomputed across all sources. Different sanitized battle contents for one room quarantine every variant, including across trainers or versions. Identical evidence counts once. Source records remain available for audit. Rooms do not establish set membership or independent samples.
* Openings preserve opponent position order. Moves are counts of opponent public move events. Commander counts include both start and activation signals. The room count with a signal avoids treating every signal as a separate activation. No causal or policy conclusions follow.

The optional rosterFingerprint field hashes a versioned, format-specific JSON array of six sorted set representations with exact M-D species IDs, ability, item and sorted move IDs. An explicit empty item means itemless. The conservative four-move check and pinned dex allowlists may omit valid unusual sheets. Learnset checks do not certify tournament legality. No inference from leads, nicknames, EVs or hidden information. Repeated sheets can belong to different people. Future identity research would require separate opt-in consent, a revocable random participant identifier in a separate access-controlled store and explicit authorized linkage with retention limits. No identity mapping is implemented.

## Review evidence

Changed files are arena/opponent_memory.py and arena/test_opponent_memory.py for persistence and queries, arena/roster.mjs and arena/test-roster.mjs for roster context, arena/state-adapter.ts and arena/test-full-protocol.ts for terminal output and native assertions, .github/workflows/arena-adapter-test.yml for offline checks, and this note.

Local commands and passing test counts follow.

```sh
python -B -m unittest discover -s arena -p 'test_opponent_memory.py'  # 11
node --test arena/test-roster.mjs                                   # 4
python -B -m unittest discover -s tests -p 'test_migration_gate.py'  # 14
python -B -m unittest discover -s tests -p 'test_weather_preview.py' # 3
python -B -m unittest discover -s tests -p 'test_md_offline_setup.py' # 4
git diff --check
```

The Python suite creates temporary synthetic supervised files. The Node suite reads the checked-in Commander and Chimera control pastes and uses a synthetic JSON sheet decoder for a preview/terminal adapter test. No real results were imported. The native pilot now compares terminal fingerprints with the opposing team and checks missing-side fallback. Native execution is unverified locally because champions-lab is absent and bootstrap requires network access. The existing CI pilot runs node scripts/arena_test_full_protocol.ts from the staged champions-lab directory. Merge and certification remain with Professor Zhu Li Moon.
