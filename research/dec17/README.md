# M-D preview and Discovery comparison • December 17, 2026

This is an offline experiment. It does not change any trainer, fixture selection, account setting, team upload or launch authorization. Both Arena trainers use the same heuristic player. Each room creates a new player. No prior game or opponent history is passed into its preview.

## Data and scope

Field sources are linked in field.json and check.json. The online M-D snapshot from [Ho-Oh's Battle Tower](https://hoohbattletower.com/usage/M-D/online) covered 6,329 teams and 142 events. The five source events were Sitrus #87, Alpensee #88, Tuesday Throwdowns #5, Mons at Noon #2 and Pomelo on December 17. Taking the first half of the standings rounded up per event gave 175 rosters. Rillaboom appeared on 101, Sneasler on 78 and Basculegion on 50. Roster-only rows inform exposure counts and are never silently converted to full teams.

Each detailed row stores species, item, ability, nature and moves. The engine infers Stat Points with ruleSpread. Normalize regional names for Showdown. For each published Mega ability that cannot apply to the registered base, inferredBaseAbilities records both values. These are reconstructed builds. Verify them against the source before attributing a spread or base ability to a player.

The source events yielded 37 sheets. Their five winners supply Discovery challengers alongside three existing Kaede teams. Remove all five winners from every screening schedule so the same 32 opponents face every entry. Choose the highest win count among non-control Discovery builds with zero invalid choices, breaking ties by ID. This is exploratory selection only. Unknown exact-set frequency remains quarantined under data/md/discovery-mode.json.

The second panel uses 48 sheets from six separate events. It was fixed before the second run. Event separation does not ensure player independence. The additional subset in summarize.py excludes matching top-sheet display names (trimmed, case-insensitive) or six-species rosters from the source events and retains only the first remaining example per name and roster. This is a sensitivity check, not proof of distinct human identities. The 34 retained sheets were specified before the check results.

## Method

Each opponent plays twice with sides reversed and different seeds. The corresponding cells share seed, side and opposing policy across candidates. Only outright wins count. In the Reina comparison the experiment asserts that her four selected slots stay the same. It rescans six openings over fifteen possible enemy pairs, accounting for speed, Fake Out, reset threats and how Commander removes an independent action. A proposed change must then clear a margin in three paired simulations of up to twelve turns with estimated opponent spreads. Any invalid simulation keeps the original lead. The actual enemy's Stat Points are withheld. A bench selection alone does not prove later Commander activation. The native log is checked separately for that event.

The original 74-game development pass had three source rows with Mega abilities assigned to base forms and included winner mirrors. Its results are superseded. The follow-up uses different timing logic, with no performance claim based on the first run.

## References checked

- [PokéSynergy action scoring](https://pokesynergy.app/systems/battle-ai-thinking-and-scoring) and [systems](https://pokesynergy.app/systems) informed comparisons of distinct choices and separate preview evaluation. No private team import or interactive analysis was completed.
- [Nolelle preview](https://github.com/Nolelle/pokemon-vgc-ai/blob/main/src/vgc/team_preview.py) enumerates four-member selections and their lead pairs. [LivePreviewPlanner](https://github.com/philmantatsky/VGC-Pokemon-Showdown-AI/blob/main/vgc_bench/src/live_preview.py) aggregates plans across opponent hypotheses. Reviewed for concepts only.
- [Xatu](https://arxiv.org/abs/2612.20094) investigates within-series and rematch adaptation. This experiment uses independent games. Do not infer series membership from adjacent room IDs.

## Reproduce

From the repository root after the pinned M-D offline setup, run the following commands. The full comparison is separate from normal Arena dispatch.

```bash
cp research/dec17/{screen,timing}.ts champions-lab/scripts/
(cd champions-lab && node scripts/screen.ts)
python research/dec17/summarize.py reports/arena/dec17/games.json
python research/shared/coverage_audit.py --dex champions-lab/data/dex.json --teams reports/arena/dec17/teams.json --field reports/arena/dec17/opponents.json --output reports/arena/dec17/coverage.json
```

## Recorded findings

The [native run](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/50119590660) completed the 1,024 scheduled games, all with decisive results and no reported invalid choices. Its separate coverage stage rejected a source spelling of U-turn. Reprocessing the same artifact with that name normalized against the pinned dex succeeded. The screen now resolves move names through the dex when preparing coverage. The comparison used 666 additional short simulated games internally. They do not count toward the 1,024.

| Entry | Screen wins / 64 | Check wins / 96 | Filtered wins / 68 |
| --- | ---: | ---: | ---: |
| Reina unchanged | 40 | 53 | 37 |
| Reina timing | 39 | 56 | 37 |
| Kaede control | 44 | 62 | 43 |
| Sitrus #87 reconstruction | 43 | 63 | 48 |

Kaede's competitive fixture tied the Sitrus winner at 43. The declared lexical tie break selected 2679-1. No claim of superiority follows from this tie. Compared with the control the challenger flipped 20 losses to wins and 19 wins to losses. It led Rillaboom and Salamence in 83 of 96 games, so it is a poor example of opening diversity. It has four Ground weaknesses across base, Mega Salamence and Mega Raichu Y modes. The incumbent has three. Regigigas was missing from the field. Treat the reconstructed team as an offline alternative only. All six species exceeded 1% online usage but set-level prevalence and interactive builder review are unresolved.

Reina's challenger changed 18 of 96 openings. Seven losses became wins and four wins became losses. Commander activated immediately in 64 games instead of 82, later in 14 instead of five, and never in 18 instead of nine. The stricter comparison had four gains and four losses. Both pilots won two of eight check games against sheets with Haze or Clear Smog. Keep this experimental. No real match replays, best-of-three adaptation, ladder strength or live latency were tested in the paired panel.
