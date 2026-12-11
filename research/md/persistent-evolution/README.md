# Persistent M-D research

This offline entry point keeps separate journals for `discovery-competitive`, `discovery-exploration`, `directed-commander`, and `directed-alternative`. Existing checked-in controls and workflows are unchanged. The exact owner Venom paste remains unavailable. The [historical Venom screen](https://github.com/TBDProFabian/pokeprotocol-lab/tree/d5a9241/research/md/venom) includes a Commander baseline and a Raichu-based proxy with inferred partners. Neither identifies the owner’s exact current build. [Overnight evidence](overnight-evidence.json) records completed run metadata, recorded observations and artifact retrieval status. The results include an alternative-ability Storm Drain observation. The evidence does not change Commander eligibility or designate a replacement for Venom. The original six artifacts were recovered and verified in Assignment 006; the index records their hashes and verified results.

## Stage a verified engine

Use an isolated Champions Lab directory prepared and certified for M-D by the current offline migration workflow. From the Poképrotocol repository root with `ENGINE` set to the staged Champions Lab directory:

```sh
cp research/md/persistent-evolution/{core.mjs,campaign.mjs,tournament-source.mjs,import-tournaments.ts,run-campaign.ts} "$ENGINE/scripts/"
cp research/shared/discovery_usage_gate.ts "$ENGINE/scripts/"
```

## Collect the top half

Use the [archived Limitless snapshot](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/47677374100) where possible. Convert an extracted snapshot with:

```sh
python3 research/md/persistent-evolution/limitless_archive.py /path/to/snapshot /path/to/normalized.json \
  --source https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/47677374100 --as-of 2026-12-09
```

Alternatively use the public Limitless standings JSON with `--limitless` in place of the normalized file. Select the exclusive dates for training, development, and intake before scoring.

```sh
cd "$ENGINE"
node scripts/import-tournaments.ts /path/to/normalized.json /path/to/new-field.json 2026-12-09 2026-12-05 2026-12-07
```

A normalized snapshot contains `source`, `asOf`, and `events` with `event` metadata and `standings` rows. The intake requires corroborated M-D Champions format and completion from status or full published placement coverage. It excludes the December Las Vegas Regional, which used M-C, even if a listing says M-D. It selects every published row through `ceil(participants / 2)`, reports missing positions and unusable sheets, and never pads with lower placements. Full six-slot sheets get native pinned legality and exact 66-point budget checks. Missing Stat Points use the pinned deterministic format prior with inferred slots identified. Missing species, ability, nature, item or moves are reported rather than estimated. Exact provided values stay exact. Raw archive file hashes and anonymous sheet digests remain attributable. Equal-weight build deduplication retains source occurrences and excludes compositions repeated across chronological splits.

Direct discovery only sees format metadata in the VGC listing. Events whose regulation is available only in details need the archive adapter or another attributable normalized snapshot. The archive adapter marks missing details and mixed regulations as excluded. Observed provenance requires direct Limitless retrieval in the same invocation or a canonical Limitless API or Poképrotocol Actions source URL paired with complete SHA-256 records for each selected event’s raw files. HTTP 403 blocked the public listing and the archive download in this environment. There is no verified observed M-D field or top-half coverage claim from this work. The importer rejects empty intake and does not substitute M-C or synthetic rows.

## Run and review a campaign

Use a new durable directory per track and campaign, outside expiring workflow artifacts. Config sets `track`, `generations`, `populationSize`, `repeats`, per-step battle `limits` for each split, `initial` with the incumbent first, and legal mutation `pool`. For discovery from tournaments, `initial: "training"` and `pool: "training"` derive both inputs solely from validated top-half training sheets. Place controls first explicitly for controlled comparisons. Competitive Discovery uses the existing measured 1% gate; unmeasured evidence remains distinct from below-threshold observations. Exploration receives its own budget and journals and tests legal teams outside competitive admission. A directed experimental team must include Dondozo and a Tatsugiri form. The Commander experiment requires Commander; the separate alternative experiment allows other native-legal abilities. Choice utility goes through native legality and measured usage/role checks rather than a blanket “Choice means no status moves” rule.

```sh
cd "$ENGINE"
node scripts/run-campaign.ts /path/to/config.json /path/to/new-field.json /path/to/measured-usage.json \
  /path/to/migration-certification.json /persistent/pokeprotocol/md-discovery-001
```

Pass `-` for usage on directed tracks. Each invocation advances one complete step. Mutation, seeds, executable ordering and evidence hashes are deterministic. An interrupted step adds no record. A complete step uses an atomic no-replace append. The journal copies the frozen field, usage and evaluator provenance into hashed blobs rather than depending on action artifact expiry. Independent writers cannot both commit the same step. Move/roster order is retained in executable identity, while unordered build and species composition IDs support deduplication. Training advances the population; development selects a challenger. Synthetic holdouts run only as diagnostic comparisons. Observed holdouts remain unread by this campaign evaluator once the pair is frozen for independent assessment.

The manual `md-persistent-campaign.yml` uses the same offline M-D certification action as existing research workflows. It consumes a same-repository artifact with `config.json`, `field.json`, optional `usage.json`, an optional `journal/`, and a sealed SHA-256 index. Prepare or verify it with `python3 research/md/persistent-evolution/checkpoint_bundle.py seal DIRECTORY` and `verify DIRECTORY --sha256 DIGEST`. A run advances up to four steps and publishes a sealed successor bundle. Keep each successor in durable authorized storage before Actions retention expires. The workflow accepts no promotion decision or Arena credentials. It has no push or schedule trigger. Existing workflows remain independent.

Resume keys bind executable evidence rather than certification run IDs. Supply `gate-compile.json` beside the migration certificate. Existing journals made with the earlier evaluator identity remain readable as history; start a new journal for the updated engine evidence contract.

No incumbent changes without a manual decision. Pass an optional decision JSON as the last argument. It must specify `disposition` (`reject` or `promote`), `reviewId`, `reviewer`, and `rationale`. Promotion additionally needs `diagnostics` citing attributable external analysis and the competitive package's `evaluation` report matching the observed field hash and exact frozen executable IDs, including a successful A/A and an eligible independent holdout. Rejection needs a reason and retains the incumbent. Each decision preserves the full incumbent build and cannot be replaced in place. A successor config may embed the complete sealed record as `priorDecision` and must then start with its exact incumbent on the same track. Reviewers should retain the full prior journal and comparator study and results. This local ledger assumes trusted inputs and reviewers, provides no external attestation, and never writes to production controls or Arena state.

## Offline acceptance

```sh
node --test tests/persistent_evolution.test.mjs tests/discovery_usage.test.mjs
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_limitless_archive.py'
```

The Node suite checks top-half positions beyond 16, chronology and deduplication, wrong regulation, candidate identity, distinct tracks, requested budgets, missed/tampered inputs, atomic append, interruption and terminal evidence, and explicit decision provenance. The archive suite tests file hashes, provenance, Las Vegas exclusion despite misleading labels, and non-replacement. For a native smoke, generate local fixtures with `node research/md/persistent-evolution/smoke-fixture.mjs data/md/synthetic-seeds.json /path/to/new-fixture-dir`. Import the resulting snapshot and advance `config.json`, `directed-commander.json`, and `directed-alternative.json` through one training step, freezing, review and an idempotent fourth invocation. Expected field splits are 4/2/2 and the placement-21 control is omitted. The supplied synthetic usage input cannot generate evidence for a competitive promotion.

Current limitations are observed intake access, serial offline execution, a simple single-slot mutation proposal, a single pinned heuristic, and independent observed evaluation and external diagnostics pending. Legacy workflows continue on their existing data and schedules.

### Resumable collection on a network with authorized public access

Run `python3 research/md/persistent-evolution/collect_limitless.py NEW_DIRECTORY --as-of YYYY-MM-DD`
from this repository on a machine authorized to reach `play.limitlesstcg.com`. Repeat with the same
directory and date to resume. The collector stores original public listings, rule details and standings,
a URL/timestamp/SHA-256 receipt per downloaded resource, and a normalized snapshot. It stops on HTTP
or transport errors, including denial. It follows no redirects and requires no credentials. If a crash leaves a receipt without a published resource, collection resumes only when the new download matches that receipt.

Transfer the unchanged directory through an authorized channel. Verify the source receipts and rebuild
the normalized snapshot with the archive converter before running the pinned importer. Generic platform
“Custom format” labels do not block positively verified standard M-D rules. Explicit custom restrictions
or an incompatible format do. The normalized evidence records completion markers, missing top-half
places and incomplete sheets, and the importer still verifies final status, legality and spread provenance.

### Operational entrypoint and recovery

From the repository root, use the freshly certified engine staged by the
`md-offline` action and a sealed, frozen bundle.

```sh
python3 research/md/persistent-evolution/operate.py /path/to/bundle --sha256 DIGEST --status
python3 research/md/persistent-evolution/operate.py /path/to/bundle --sha256 DIGEST --steps 4 --report /path/to/status.json
```

The wrapper runs up to four complete steps with a shared time budget. It publishes
each as a digest-named sibling and prints its head, phase, and resume digest. At
review it emits exact packed-roundtrip-checked Showdown imports and review evidence
beside the status file. It stops before independent decision and never writes an
active team. Keep the bundle tree and its manifests in durable authorized storage.
Restart from the last verified sibling and digest. If a step was interrupted before
publication, its results are regenerated deterministically, and no prior completed
step is counted again. This is step-level recovery. Simulations within an unfinished
step can be recomputed. Use one writer per working directory and a local filesystem
with no-replace hard links (NTFS on Windows).

The Actions entrypoint takes the same-repository artifact run ID, artifact name,
manifest SHA-256, and bounded step count. For another batch, use the last
`md-campaign-checkpoint` and digest from `md-campaign-status`; archive both before
expiration. The offline PR check exercises the same CLI and three separate synthetic
tracks. This workflow remains manually dispatched and has no Arena credentials.

### Windows snapshot transfer

From PowerShell on a machine with authorized public access and Python 3.12:

```powershell
$Snapshot = Join-Path $PWD 'limitless-md'
& .\research\md\persistent-evolution\Collect-Limitless.ps1 -Snapshot $Snapshot -AsOf '2026-12-11'
Compress-Archive -LiteralPath $Snapshot -DestinationPath .\limitless-md.zip
```

Use the same date and directory to resume on an authorized network. Stop on
denial. A partial transfer can be inspected with
`collect_limitless.py DIRECTORY --verify-partial OUTSIDE_DIRECTORY/verified.json`;
the verifier requires a frozen listing, validates recorded bytes, and identifies
missing event files. Previously downloaded public exports with `events.json` and
event subdirectories can use the archive adapter above. Supply original source and
collection date and retain the originals. Import a changed intake into a new field
and journal. Frozen competition splits are immutable.
