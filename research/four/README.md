# Does choosing a different four help?

**Retain A for all three teams.** B changed 117 of 210 fours and removed many gaps in type coverage, yet lost four wins overall. Kaede's eight extra wins with C are the most promising observation. The paired roster sign test gives p = .1435 against a frozen threshold of .00833. No candidate qualified. Treat comparisons across trainers descriptively because their seeds differ.

## Native results

Each profile faced 35 fresh synthetic opponents on both sides. A uses the installed policy, B selects a four and uses the original lead ranking, and C ranks four and opening together. Changes count unordered sets relative to A. Gains and regressions count loss-to-win and win-to-loss flips. Omissions count opposing slots that lost super-effective type coverage.

| Team | Arm | W–L | Gains / regressions | Four / lead changes | Omissions |
|---|---|---:|---:|---:|---:|
| Reina current | A | 38–32 | — | — | 22 |
| | B | 40–30 | 6 / 4 | 35 / 8 | 6 |
| | C | 38–32 | 7 / 7 | 35 / 18 | 6 |
| Reina antimeta | A | 34–36 | — | — | 51 |
| | B | 28–42 | 3 / 9 | 36 / 4 | 28 |
| | C | 34–36 | 9 / 9 | 34 / 33 | 32 |
| Kaede current | A | 40–30 | — | — | 8 |
| | B | 40–30 | 7 / 7 | 46 / 14 | 0 |
| | C | 48–22 | 18 / 10 | 50 / 68 | 0 |

Wins in A / B / C order by opposing speed plan follow. Trick Room takes precedence over Tailwind. The last row overlaps the others.

| Matchup | Games per arm | Reina current | Reina antimeta | Kaede current |
|---|---:|---:|---:|---:|
| Trick Room | 18 | 7 / 8 / 7 | 12 / 10 / 12 | 10 / 8 / 13 |
| Tailwind | 26 | 16 / 16 / 17 | 12 / 11 / 13 | 14 / 15 / 17 |
| Speed reduction | 10 | 6 / 7 / 5 | 2 / 2 / 4 | 5 / 5 / 6 |
| Other | 16 | 9 / 9 / 9 | 8 / 5 / 5 | 11 / 12 / 12 |
| Commander | 8 | 4 / 6 / 5 | 4 / 4 / 5 | 6 / 7 / 6 |

[Full breakdown](results.json) includes every observed tag, paired changes, slot names and opening frequencies. [Protocol](protocol.md) defines the roster-level test and limitations. New sixes share individual sets with prior research. The heuristic type proxy ignores abilities, damage and speed, so improved coverage alone provides little evidence of better play.

## Why the same leads recur

The [post hoc sensitivity check](bonus.json) reconstructed all 210 baseline previews from the frozen player seeds. Removing only the Commander opening bonus displaced all 56 current and 60 antimeta Dondozo–Tatsugiri openings. Removing only Fake Out displaced 63 Kaede openings. These are score changes only. The priority mirror bug reproduces with Aqua Jet, but no player fixture has the priority tag. Grassy Glide is conditional. The adaptive coverage term averages both duel directions, while the shared payoff still inherits the pinned approximation.

On identical fours with differing leads, C vs B gained 3 and regressed 5 for current Reina, gained 5 and regressed 1 for antimeta, and gained 18 and regressed 11 for Kaede. Kaede C itself repeated Rillaboom–Sneasler 68 times, winning 46. Its terrain and Unburden pairing looks useful, though the experiment cannot establish optimal leads or isolate any single coefficient. A repeat count alone is a poor failure signal.

## Evidence and recovery

Pinned to #95 at 4d6555e. The M-D setup verified lab 09d5998, calc a47b552 and Showdown fa76963 against the migration contract. All five certification stages passed. Frozen study commit 676a18e preflighted 210 distinct battle tuples and 420 player seeds without retries. [Actions](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/51133146110) and local replay produced [byte-identical checkpoints](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/51133622612). Each run covered 630 games and 16,687 accepted attempts with zero invalid choices, rejections, recoveries, fallbacks or defaults. No live integration.

Use Node 24 and Python 3.12 at the repository root. Complete the commands in [.github/actions/md-offline](../../.github/actions/md-offline/action.yml) in order on a fresh checkout. For a fresh replay start with an empty reports/four. To resume, retain completed files there or copy the committed checkpoints into that directory. The runner checks source and schedule keys and checksums before skipping completed rosters. A failed triple requires replay of that roster. Never regenerate manifest.json for this study.

```sh
sha256sum -c research/archetype/inputs.sha256
node --test research/four/test.mjs research/archetype/test*.mjs research/shared/test-native-evidence.mjs research/adaptive/test-preview.mjs
for i in 0 1 2; do node research/four/run.mjs "$i" || exit 1; done
diff -qr research/four/checkpoints reports/four
node research/four/report/build.mjs
node research/four/report/bonus.mjs
git diff --exit-code -- research/four/results.json research/four/bonus.json
```
