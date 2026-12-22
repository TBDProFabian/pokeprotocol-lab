# Offline archetype transfer

Keep the baseline. Across 420 matched comparisons the proposed rule reversed 11 losses and 11 wins. The intervention only reorders the selected four. It cannot fix a missing team member or establish how well a roster performs against humans.

| Profile | Baseline wins / 140 | Experimental wins | Changes | Gains | Losses | Qualified plan |
|---|---:|---:|---:|---:|---:|---|
| Reina current | 70 | 69 | 32 | 7 | 8 | Trick Room |
| Reina antimeta | 60 | 61 | 28 | 4 | 3 | No listed speed plan |
| Kaede current | 82 | 82 | 0 | 0 | 0 | None |

Compare within each row. Profiles use different seeds. See [protocol](protocol.md), [seed amendment](seed-amendment.md) and [all results](results.json), including overlapping difficult subsets. The first profile reproduced all original non-timing fields. The amended study completed 1,956 games and 49,147 audited attempts with zero invalid actions, rejections, recoveries, fallbacks or defaults. Separately the prior 576-game adaptive replay reproduced research/adaptive/results.json excluding timings.

## Reproduce

From the repository root with Node 24 and Python 3.12, complete the pinned setup and gates in .github/actions/md-offline/action.yml. Then run

```sh
sha256sum -c research/archetype/inputs.sha256
node --test research/archetype/test*.mjs
node research/archetype/coverage.mjs
node research/archetype/run.mjs
```

Use a fresh output directory. Require a successful exit including the schedule exhaustion check. The three reports in reports/archetype form the results array in protocol order.

## Owner-only coverage

After local setup, with the private vault mounted, an optional read-only query is

```sh
mountpoint -q "$PRIVATE" && node research/archetype/coverage.mjs Reina antimeta "$PRIVATE/ledger.json"
```

Other scopes are Reina current and Kaede current. Counts use only eligible projected rooms for the requested team hash. Only exact matches to retained public sheets can be classified. Unknown sheets stay unknown. Eight rooms is the initial count threshold. Opening frequency, alternative coverage and gain checks still apply. Public-only mode reads no ledger and reports zero matching rooms by construction.
