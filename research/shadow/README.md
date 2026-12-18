# Owner runbook · local shadow preview

The init, sync, status and shadow commands are offline. Only the separate [supervised launch procedure](LAPTOP.md) can start the existing Arena runner. Use the [frozen policy](../adaptive/protocol.md) from #85. #86 is a separate replication. No cloud persistence is configured.

## Prepare once

Use Linux or a POSIX laptop with directory locking and fsync, Python 3.12 and Node 24. From the repository root follow [pinned setup](../adaptive/README.md#local-reproduction) through the battle gate for native previews. Ingestion and status only need Python. Use an approved, encrypted, owner-only local directory outside all Git checkouts and sync folders. The checkpoint is private plaintext. The checksum detects corruption and cannot authenticate edits. Never use a shared runner for private inputs.

```sh
umask 077
# Set PRIVATE to an absolute path on the approved volume first.
mkdir -p "${PRIVATE:?}/inbox"
chmod 700 "$PRIVATE"
# Once, for new storage or to adopt an intact #87 ledger
python -B research/shadow/cycle.py "$PRIVATE" init
```

## After each completed session

Choose an **existing** completed supervised trial and its matching numeric run and artifact IDs. The expected existing artifact is named `arena-supervised-trial-receipt`. If authorized, download it directly into private storage from that run's Actions page. With an already authenticated GitHub CLI, the following read-only commands also work from the checkout. Set RUN to the numeric run ID first. Use a fresh destination for each download. Do not create a new run or upload anything.

```sh
gh run view "$RUN" --json workflowName,status,conclusion
gh api "repos/TBDProFabian/pokeprotocol-lab/actions/runs/$RUN/artifacts" \
  --jq '.artifacts[] | select(.name=="arena-supervised-trial-receipt") | [.id,.expired]'
# Set ARTIFACT to the matching, unexpired numeric ID.
gh run download "$RUN" -n arena-supervised-trial-receipt -D "$PRIVATE/downloads/$ARTIFACT"
```

For multiple attempts or ambiguous names, verify the exact ID and extract the correct artifact manually. Copy just the two files from the extracted arena-trial directory. Use an immutable run/artifact directory and finish the copy before syncing.

```sh
src="$PRIVATE/downloads/$ARTIFACT/arena-trial"
dest="$PRIVATE/inbox/$RUN/$ARTIFACT"
mkdir -p "$PRIVATE/inbox/$RUN"
mkdir "$dest" && cp "$src/events.jsonl" "$src/receipt.json" "$dest/"
python -B research/shadow/cycle.py "$PRIVATE" sync
python -B research/shadow/cycle.py "$PRIVATE" status
```

Sync rescans staged folders and atomically adds only new evidence to `ledger.json` (the #84 format). It requires an initialized 0600 checkpoint. Never run init as a recovery shortcut. Keep .initialized with your backup. Keep one writer. A repeat should add zero records. After checking the summary, archive staged folders privately outside the inbox to bound future scans. Moving a folder never retracts history. Keep verified backups on approved storage. On checksum failure stop, restore a verified backup and replay archived inputs. Never silently start over.

Check `eligibleDelta`, diagnostic reasons and both trainers' fingerprinted rooms, versions and largest matchup. Different sources can describe the same room. Exact copies add no weight. Conflicts remove all variants from eligibility and can make the delta negative. Reconnects, interrupted or incomplete sessions and unknown results do not teach the policy. Original inputs and any diagnostic records remain private. Keep all outputs out of Git, CI, caches and shared logs.

## Inspect without playing

Place an authorized nickname-free, six-set public Showdown paste at `$PRIVATE/sheet.txt`. Use public fields only. A fingerprint cannot recover a missing sheet. Hold seed, side and sheet order constant across comparisons.

```sh
python -B research/shadow/cycle.py "$PRIVATE" shadow Reina sheet.txt --seed 1 --side p1
python -B research/shadow/cycle.py "$PRIVATE" shadow Kaede sheet.txt --seed 1 --side p1
```

The display compares a fresh native heuristic baseline with a proposal. Neither is submitted. An incomplete sheet yields null previews because there is no trustworthy native input. With a valid baseline, every declined change returns it verbatim. An unmatched team version means the same trainer saw this sheet with another packed team. No transfer across trainers or versions occurs. The policy requires eight matching rooms, 60% modal opening share, three examples each for baseline and alternative against that opening, and 0.15 frequency-weighted improvement after shrinkage. Insufficient alternative evidence is expected with repeated leads. Never force diversity to fill gaps. A recommendation reorders only the selected four and says nothing about hypothetical live wins.

## Synthetic verification

```sh
node --test research/shared/test-native-evidence.mjs research/adaptive/test-preview.mjs arena/test-roster.mjs research/shadow/test-reasons.mjs
python -B -m unittest discover -s arena -p 'test_opponent_memory.py'
python -B -m unittest discover -s research/adaptive -p 'test_memory.py'
python -B -m unittest discover -s research/shadow -p 'test_cycle.py' -v
```

The cycle tests run two unmodified native baseline battles, then use scripted supervised-format fixtures in temporary directories. Scripted alternatives and outcomes test decision thresholds only. The private CLI refuses CI execution. CI calls the underlying functions with generated fixtures and persists no private artifacts.
