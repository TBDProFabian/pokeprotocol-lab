# Frozen Froslass research | 2027-01-01

These are offline comparisons. No production policy, certified team, credentials or live Arena settings were changed.

## Switch decisions

[Case 55](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53197421135) reproduces the original active game before modifying turn three. On the original seed the double switch and its reversal both lost. Leaving Sneasler in while switching Froslass to Basculegion won. Sneasler was knocked out before attacking. The useful distinction is preserving Kingambit, not the damage from Close Combat.

| Same situation, 24 additional seeds | Wins |
|---|---:|
| Basculegion left and Kingambit right | 0 |
| Basculegion left and Sneasler stays | 16 |
| Kingambit left and Basculegion right | 17 |

The turn prefix and opposing choice match within pairs. This is a targeted stress test of one situation, not 24 independent opponents.

[Destination review](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53197790113) reproduced all 400 original hashes and checked all 12 voluntary double switches one at a time, including two from one battle. Both arms won four of the twelve comparisons. Five games changed length and no winner changed. Do not reverse switches automatically. Preserve the specific revealed-attack scenario for testing replacement risk.

## Lead transfer

The fixed intervention only considers the challenger's selected four. When Sneasler leads beside Froslass with Kingambit first in reserve, or beside Archaludon with Primarina first in reserve, exchange Sneasler and that reserve. This tests two fixed contexts derived from prior data. It does not test learning during play or a complete retrieval system.

The opponents are older archived teams from December 18–24. Their base-species rosters were deduplicated and excluded if present anywhere in the December 25–28 development field. The periods are distinct. These are unseen relative to that development field only. Older lab projects could have used them. Each retained roster is tested from both sides. Unchanged decisions reuse one result and are not counted as additional native games.

The first generated runner failed syntax validation due to a duplicate variable. A subsequent sandbox refusal identified an unsupported Illusion replacement. Checking only the active Pokémon had missed Zoroark on the bench. The shared offline Froslass builder now checks all preview slots for Illusion, Imposter and Transform before planning. An initial attempt patched a different planner module. The corrected run checks both arms against their baseline for unsupported teams. The strict native evidence checks still apply.

A second stop came from a discrepancy between simulated and observed public state. A mismatch now discards the whole tree before any action is suggested. The actual baseline choice remains in force. Public field differences are recorded for review. Other sandbox errors still stop the run. No partial workflow is included in reported results.

[Completed transfer run](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53198790393) used four shards with identical manifests. The scorer checked all 174 unique side/roster pairs across 87 rosters and 18 historical tournaments.

| Scope | Keep | Trial | Recovered | Lost |
|---|---:|---:|---:|---:|
| All 174 cases | 102 | 108 | 10 | 4 |
| 25 Froslass + Kingambit nominations | 16 | 19 | 7 | 4 |
| 12 Archaludon + Primarina nominations | 9 | 12 | 3 | 0 |
| 166 without fallback | 98 | 104 | 10 | 4 |

The 37 changes span 24 rosters from 13 events. Team-level net effects were positive on seven rosters, neutral on 14, negative on three. Dropping any one event left at least four additional wins. The two sides independently netted +2 and +4. This supports testing another archetype while keeping the contextual swap experimental. The second context covers just six distinct rosters.

Four cases with Zoroark used baseline opening actions. Four other cases concerned opponents 83 and 216, both with Trace Gardevoir. Three recorded differing copied abilities and one recorded a sample reconstruction mismatch. The safe fallback avoids scoring inconsistent positions. Exact simulation of copied abilities remains unresolved. Only one of the eight fallback cases had a lead swap and both versions won.

## Endgame

[First two-on-one review](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53198340926) compared the first turn with two active, non-fainted allies and one remaining opponent against the highest-ranked distinct joint choice returned by the heuristic. All 400 original battle hashes matched. The control won 34/35 such games and the challenger won 48/51. Of 85 available alternatives, none rescued a loss and two turned wins into losses. The other case had no distinct ranked alternative. Retain the normal policy in this situation. No conclusions here about 1v1, 2v2 or playing from behind.

## Sequential archetype stress

[Commander then Trick Room](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53199299906) used the December 17 Commander file and OffMeta16 row 124 as fixed diagnostic teams. Both passed native team validation. Each faced the same 12 weekend opponents from both sides. This is a mechanics test with 24 situations per team, not a team ranking or certification. Neither team inherited a Froslass swap.

Commander used Dondozo, Tatsugiri-Droopy, Rillaboom, Gholdengo, Glimmora and Gliscor. Both members were selected 24 times, led together 20 times and activated Commander 22 times. The normal result was 13–11. Forcing both into the lead in the other four games increased activation to 24 without changing any winner.

The Trick Room team used Hatterene, Mawile, Araquanid, Indeedee-F, Mudsdale and Torkoal. It went 7–17. The engine brought at least one setter 19 times and always led one when available. It selected both only once and already led both then, so no alternative pairing could be tested while keeping those selections fixed. Its own Trick Room move appeared in 15 games. All seven wins were in that group, an association that could reflect when it was safe to set up. All five games without a setter ended in losses. These five contained only three distinct opponent rosters.

## Setter follow-up

[Paired setter experiment](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53199890797) compared the original four with replacing the last reserve Mudsdale with Hatterene and then exchanging Hatterene and the first lead. The other lead was always Torkoal. The five original baseline summaries matched. Agent seeds and opposing preview stayed fixed while simulator seeds varied.

| Arm | Original wins / 5 | Additional wins / 30 | Own Trick Room move in additional games |
|---|---:|---:|---:|
| Original selections | 0 | 4 | 0 |
| Hatterene in reserve | 0 | 0 | 1 |
| Hatterene + Torkoal lead | 2 | 15 | 30 |

On additional seeds, leading Hatterene recovered 13 wins and lost two versus the original. Net gains were zero, eight and three for opponents 1056, 1074 and 1104 respectively. The lead comparison against the same four with Hatterene in reserve isolates positioning. The comparison against the original also changes the selection. The five cases were chosen after observing losses. This is a targeted diagnostic for three opponents, not an estimate across the field. Evaluate a setter plus payoff lead on other opponents before changing preview priorities. Do not mandate Trick Room or a lead.

## Reproduction

Run check_preview.py after the Froslass build. Run transfer_score.py with one or more extracted artifact directories. For the transfer run, pass the parent of the four transfer-0 through transfer-3 directories. Keep each other workflow's artifacts in a separate directory. Run with Python assertions enabled.

Completed experiment counts are 211 transfer battles, 75 case-specific switch battles, 412 destination review battles, 485 endgame battles, 52 archetype battles and 105 setter battles. These 1,340 native executions include deliberate repeats. Aborted attempts are excluded.
