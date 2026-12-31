# Froslass opening diagnostics

The control and g1_4 challenger are frozen. All experiments are offline. No team, policy, or live setting changes.

## Opening stability

[Run 53046711596](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53046711596) replayed all 76 overrides from the original 400 games. Both arms share the same team selections, agent seeds, opponent opening and battle seed within each pair. The original active event hashes and both original outcomes matched. The six additional seeds per case vary simulator randomness only.

| Team | Original rescues / regressions | Additional rescues / regressions | Additional net positive / flat / negative openings |
|---|---|---|---|
| Control | 10 / 1 | 51 / 16 | 19 / 7 / 5 |
| Challenger | 11 / 4 | 65 / 33 | 23 / 13 / 9 |

These are correlated repeats of exposed situations. They cannot estimate improvement on unseen opponents.

| Original loss | Action change | Net wins in six repeats |
|---|---|---|
| 55 | Sneasler Protect to Fake Out | -6 |
| 123 | Regieleki Electroweb to Thunderbolt | -1 |
| 129 | Sneasler Dire Claw to Protect | -4 |
| 155 | Primarina Protect to Kingambit switch | 0 |
| 178 | Sneasler Protect to Fake Out | -2 |

Reject a blanket ban on replacing Sneasler Protect with Fake Out. Keeping Protect across all ten matching overrides regained 12 and lost 11 in the added comparisons, including six regained in case 55 alone. A conservative veto requiring two other losing rosters outside the event and no supporting wins never fired. Preserve abstention. Cases 57 and 165 also lost at least four net wins in the repeats despite escaping the original five-loss audit.

Remaining Pokémon counts first diverged on turn two in three original regressions and turn three in two. Follow-up review should include switch exposure, damage and lost actions. Counts alone do not establish move causality.

## Preview memory

For each query exclude its entire tournament and all copies of the opposing six species. Votes collapse repeated evidence by roster. Require at least three rosters and two more favorable than unfavorable votes. For Sneasler match partner and incoming reserve. For Veil match partner. No future turn or opposing selected lead enters the query.

Swapping every eligible lead cost seven wins. Selective swaps recovered nine and lost three against the tools-off baseline in 38 nominations. Forced Veil cost three wins and no conditional Veil nominations qualified. These rules were explored on the archive and require separate validation.

## Reproduction

Run audit.py with the original active, paired and lead artifact directories in that order from a scratch folder. It writes nominations.json for comparison to the committed fixture. Pass the original active directory and robust.jsonl to guard.py. Pass robust.jsonl, comparison.jsonl and optionally swap.jsonl to score.py. All scripts require Python assertions enabled. The workflow generators operate only on disposable generated runners.

## Follow-up trace

Run switches.py on holdout.json. Across 400 active traces, 12 turns had two friendly switches before the first logged move. One incoming Pokémon fainted later on that turn. Case 55 used Protect on both slots turn two against Flare Blitz and Psychic Fangs. On turn three the two switches exposed Kingambit to Blaziken's now revealed Flare Blitz. The displayed trace confirms the knockout. This is a regression fixture for evaluating both destinations against revealed attacks. It does not justify banning double switches. The event filter cannot establish intent or reveal the unchosen alternatives.

## Active confirmation

[Run 53047084940](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53047084940) passed after correcting a generator name collision. Both policies use active opening logic with learning disabled. All 38 original keep traces reproduced. The swaps recovered 10 and lost 2 on those seeds. Across the six additional seeds per case they recovered 60 and lost 24. Froslass plus Kingambit accounted for 49 recoveries and 20 regressions, Archaludon plus Primarina for 11 and 4. Of the 38 nominated situations, 22 had positive net results, eight were flat and eight negative.

Keep this rule in shadow evaluation. New randomness on previously studied opponents does not establish transfer. Next evaluate on untouched roster groups and test revealed-attack risk in joint switches. Retain Froslass as control. Commander follows those checks, then Trick Room.
