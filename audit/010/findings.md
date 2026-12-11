# Assignment 010 competitive population evolution

Base is merged PR #65 at `b379ba5`. The verified #009 tournament field has SHA-256 `eb55c36638896e781283f024146abdb8e90f39aee80712e25f98803551512fc9`. No Arena workflow was dispatched and no active team or promotion decision changed.

## Continuation and independent validation boundary

All three final #009 bundles were verified against their sealed manifests and journal chains. Each child journal binds its parent's sealed digest, frozen review, trained population IDs, and cumulative generation offset. The prior journal stays immutable because the tuning opponents and mutation inputs changed. The competitive successor uses the prior 64/100 challenger as its experimental baseline; Commander and exploration retain their prior incumbents. This is one additional generation per lineage. The retired #009 holdout is recorded by digest and never scored or passed into the campaign bundles. A separate unused training event supplies a schema-required placeholder for the old journal runner. Runs stop at phase `frozen`, before any confirmation or promotion. No newer tournament evidence branch was available.

The campaigns consumed 936 battles: 416 Commander, 208 competitive, and 312 exploration. Commander selected the Regidrago/Corviknight combination. Competitive proposed Froslass → Regieleki and Alolan Ninetales → Gholdengo, and retained its baseline. Exploration proposed Heatran, Volcarona, and Froslass replacements and retained its baseline. The unrestricted proposal pool includes generated candidate sets from native-dex learnsets beyond those in the observed archive. Native validation and the single-slot proposal cap still apply. This run is not a complete legal-roster search.

## Paired spread and decision diagnostics

The 288 additional games use nine previously unscored compositions from the development event, with two sides and two spread assumptions for eight rosters. The alternative scenario moves up to eight legal points from Speed and offense into HP. Teams were revalidated. This is sensitivity analysis within an already used event, with zero new-event independent-confirmation games.

| Candidate | Inferred opponent spread | Bulk-shift opponent spread |
| --- | ---: | ---: |
| Curly control | 11/18 | 8/18 |
| #009 Regidrago route | 11/18 | 12/18 |
| Regidrago + Corviknight | 11/18 | 14/18 |
| Corviknight with Taunt over Roost | 11/18 | 14/18 |
| #009 Regidrago route, Rillaboom U-turn over Knock Off | 14/18 | 13/18 |
| Kaede competitive incumbent | 16/18 | 14/18 |
| Kaede exploration incumbent | 1/18 | 4/18 |

All nine diagnostic compositions carry a Ground attack and only one carries Haze. Haze-only rates have two side-swapped games per spread assumption. The U-turn variant won both in both scenarios, with a tiny sample. The frozen Regidrago/Corviknight build shows bulk-scenario upside without proving improvement against Fire or Haze. Dondozo and Tatsugiri remain mandatory, with Commander required for this branch of directed research. The Heatran/Rillaboom Curly control serves as a fixed baseline. No pure item, ability, or Mega superiority claim follows.

The U-turn variant and the #009 Regidrago route both chose Dondozo/Tatsugiri leads 14/18 times in the original-spread panel, and their selection of the four Pokémon and Mega-use count were identical. Switching increased from six to eight, and U-turn first appeared on turn 11 in this sample. This is evidence of the recorded policy behavior, not proof of individual decision quality or causal timing. The raw actions preserve turn, move, switch, and Mega events. There is no repeated-lead penalty.

## Round robin and resumption

The circle schedule covers 23,005 distinct unordered pairings of 215 observed training builds. Each pairing uses one field-and-pair-derived seed and both sides. A complete run is 46,010 games. The shard writer publishes only complete native-valid results into an exclusive file. Repeating the first shard verified the existing record and ran no games. The aggregate checks field identity, deterministic seed, schedule indices, paired-side coverage and overlap before rating. Bradley–Terry opponent strength is regularized. Archetype coverage and tournament finish percentiles are reported separately, so tournament wins are not multiplied into simulator wins. Ratings remain provisional until coverage is much broader.

Use `ROUND_ONLY=1 PAIR_START=... PAIR_COUNT=... bash research/md/population-010/run.sh PREDECESSOR_DIR FIELD_JSON OUTPUT_DIR` for a new shard after staging the pinned engine. The manual workflow also accepts the zero-based start and count and publishes recoverable artifacts. Store all covering shards and run `node research/md/population-010/aggregate.mjs FIELD_JSON OUTPUT_JSON SHARD_JSON...` to reject duplicate indices and rebuild ratings. The next promotion panel needs newly collected eligible events, frozen before comparative scoring.

Eight nonoverlapping local shards recorded 2,568 pairings and 5,136 games (11.16% of the complete matrix). They used 313.1 seconds of wall time, 714.2 process CPU seconds, and a maximum process RSS of 1,108,304 KiB. At that throughput the full matrix is approximately 47 minutes of two-worker wall time, before orchestration overhead. Each build has seen 23 or 24 distinct opponents. The leading provisional Haze/Tailwind build rated 1715 on this scale and had opponents from only two source events. Shard 1284–1604 was separately executed in GitHub Actions. Aggregate figures here are from the local raw shards and exclude GitHub's shard until its raw archive is available.

The exploration pool has 1,572 entries, including 282 generated sets outside archived training builds. Generated set proposals do not introduce synthetic opponents. All three exact parent bundles and all three new frozen bundles are archived here, along with raw local matchups and an opponent-strength rating table.
