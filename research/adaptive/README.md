# Offline adaptive preview

The [frozen protocol](protocol.md) precedes the comparison. This experiment consumes historical public openings and terminal results only. The policy runs once after the heuristic preview, before the opponent's current opening is known. It preserves the selected four, turn policy and both current teams. It never reads a room number as a set or a sheet as a person. Pair estimates pool different bench choices and side orders. A repeated roster can reflect multiple players, a single player or a deterministic simulator. Confidence shrinkage does not remove this dependence.

## Local reproduction

Use Node 24 and Python 3.12. In a clean lab checkout prepare the engine with the repository's pinned offline setup and native evidence overlay. The following commands stop after the battle gate. Use a previously prepared matching engine by starting at the copy step.

```sh
python -B scripts/migration_gate.py verify data/md/migration-contract.json reports/md
python -B scripts/md_offline_setup.py
python -B scripts/md_patch_calc.py champions-lab/vendor/damage-calc
python -B scripts/migration_gate.py compile data/md/migration-contract.json reports/md
for stage in regression changes battle; do
  python -B scripts/migration_gate.py run data/md/migration-contract.json reports/md "$stage" || exit 1
done
cp research/adaptive/experiment.ts champions-lab/scripts/
(cd champions-lab && node scripts/experiment.ts)
```

Setup downloads pinned sources and build dependencies. The comparison itself runs locally. It creates a temporary synthetic ledger using the existing checkpoint and room classification code. Its explicitly synthetic openings come from verified native team selections. They have no supervised receipt and never enter private storage. The Python bridge projects only trainer, team hash, fingerprint, two pairs and outcome. The native runner keeps battle logs in RAM to measure first Commander activation, then discards them. Only reports/adaptive/summary.json is uploaded by the bounded PR job. The private path is disabled in GitHub Actions.

```sh
node --test research/shared/test-native-evidence.mjs research/adaptive/test-preview.mjs arena/test-roster.mjs
python -B -m unittest discover -s arena -p 'test_opponent_memory.py'
python -B -m unittest discover -s research/adaptive -p 'test_memory.py'
```

## Tomorrow's private receipt workflow

1. On authorized private storage outside Git, extract one completed supervised artifact per directory. Keep inputs immutable. Use the numeric run and artifact IDs from the source. Use a single writer, a private terminal and a persistent ledger file. Do not upload receipts, memory, account identifiers, team pastes, command output or raw logs. Do not use the public CI runner for this step.
2. From the repository root with the pinned engine prepared, supply absolute paths. Repeat the import for each artifact. Check every exclusion in the local output. An import can succeed with only diagnostics.

```sh
umask 077
python -B arena/opponent_memory.py "$ledger" import "$directory" "$run_id" "$artifact_id"
cp research/adaptive/experiment.ts champions-lab/scripts/
(cd champions-lab && node scripts/experiment.ts --private "$ledger" "$public_sheet")
```

3. The optional sheet is a locally held, nickname-free six-set Showdown paste of known public OTS fields. Supply more distinct paste paths as additional arguments or omit all pastes to probe the 12 research sheets. A digest cannot reconstruct a sheet. Never invent missing OTS from leads. No identity lookup is required. The dry run reports matching rooms and changed previews by trainer at one fixed seed per sheet. Each current fixture's packed version includes the supervised shiny flags. Unknown versions, incompatible evidence and missing fingerprints cannot trigger changes. Reconnect diagnostics and conflicting rooms are excluded by the ledger. A corrupt checkpoint stops the dry run.
4. This checks availability and decisions only. For prospective testing, freeze the ledger before the first evaluation room, reserve later receipts separately and exclude any room shared across splits. Do not estimate hypothetical wins from observed outcomes. For counterfactual comparisons use a separately preregistered paired native simulation, disclose assumptions about hidden spreads and label the evidence synthetic. No automatic updates, deployment or promotion.
