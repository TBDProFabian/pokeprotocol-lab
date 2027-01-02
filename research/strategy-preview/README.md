# Strategic preview experiment 1

This is an offline research branch. It changes neither the live engine nor the certified teams. The new planner sees a proposed four, the team's own six sets and a public opponent sheet restricted to species, moves, item and ability. It never receives the opposing selection, battle seed, team ID or win label. No results update its decisions during evaluation.

## Decisions

* For a team with at least four Speed-lowering natures and a Trick Room setter, preserve an existing setter lead. Otherwise retain a slow attacker, favoring Eruption or Water Spout, and consider an available setter. Keep the original choice against an opposing Trick Room option, Roar or Whirlwind. Against Taunt require Magic Bounce or Mental Herb. These are conservative preview heuristics. They do not model all disruption, effective speed or survival.
* For a lead that benefits from weather or Psychic Terrain, consider an existing reserve that can supply it. Decline in the presence of listed competing field abilities. A separate rain experiment relaxes the selection constraint.
* Record immediate, delayed and alternative Commander openings without forcing a pairing. Preserve flexible leads when no specific dependency was detected. The planner does not change the turn-by-turn move policy.
* The research candidate makes up to one preview substitution. When bringing a setter from outside the four, it moves the displaced lead into reserve, dropping the last original reserve. This can carry a substantial opportunity cost.

## Frozen comparison

[Run 53220948892](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53220948892) excluded the 12 opponents from the earlier archetype pilot. The remaining 56 rosters span seven events and were previously used in other lab research. This is a check on different Trick Room matchups, not a blind certification field. Other teams faced a deterministic sample of 12 rosters each from both sides.

| Team | Situations | Changes | Original wins | Candidate wins |
|---|---:|---:|---:|---:|
| Trick Room | 112 | 12 | 31 | 34 |
| Rain | 24 | 0 | 17 | 17 |
| Sand | 24 | 0 | 13 | 13 |
| Psychic Terrain | 24 | 0 | 10 | 10 |
| Commander | 24 | 0 | 8 | 8 |

The comparison used 220 native games and 4,298 audited attempts. Unchanged choices reuse their original result. No effect can be estimated for a rule that never triggered. The control teams are not evidence that the planner improved those archetypes.

Trick Room already had a setter leading in 87 situations. Thirteen preserved a different plan against an opposing setter. Twelve changed across eight rosters, with two original wins and five candidate wins. Three rescues and no regressions came from two rosters. Trick Room was actually used on turn one in seven of those 12 games. Providing a setter does not require choosing the move.

## Paired confirmation

[Run 53221714582](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53221714582) used every changed Trick Room situation and every rain case in which Archaludon led without Politoed in the four. Baseline results were not a selection criterion. We froze agent seeds and replayed the original simulator seed and six additional simulator seeds for each of the 33 cases. Opposing selections were checked within every pair. An earlier attempt stopped because a legacy reserve mode changed the opposing lead. Those results were discarded. The corrected generator removes the legacy rotation and accepts only the three trial arms.

| Set | Original plan | Setter in reserve | Setter leading |
|---|---:|---:|---:|
| Trick Room original seeds | 2/12 | Not tested | 5/12 |
| Trick Room additional seeds | 15/72 | Not tested | 32/72 |
| Rain original seeds | 15/21 | 15/21 | 11/21 |
| Rain additional seeds | 98/126 | 90/126 | 66/126 |

Trick Room recovered 22 and lost five on the additional seeds. Across eight opposing rosters three improved, three were neutral and two declined. The two largest gains were +12 against roster 1119 and +7 against 1059. Removing both leaves a net loss of two. This is a post hoc concentration check. Repeated seeds on the same rosters are correlated. Treat this as a candidate for matchup-specific testing, not general evidence to always bring a setter.

For rain, adding Politoed to the last reserve slot cost eight wins. Moving Politoed from there into the lead beside Archaludon cost another 24 with the same four. Leading Politoed increased games with an Electro Shot use from 67 to 81 compared with the original. It recovered 12 wins and lost 44. More uses of a synergy move were a poor proxy for winning. Keep the option to play without rain. These outcomes concern this particular six and 11 distinct opponents.

## Decision and reproduction

Retain normal preview in production. No live tests or certification changes. The next useful experiment is to compare the value of the teammate being displaced with the likely benefit of setting up, then verify on new rosters. Do not hard-code the opponent IDs in the planner.

Run test.mjs from the repository root with Node. The local properties cover 360 ordered fours for each of four rosters, alongside targeted checks. The research workflows build disposable offline engines with strict native evidence. For the two runs, extract the seven artifacts into subdirectories named strategy-0 through strategy-3 and confirm-0 through confirm-2, then run python research/strategy-preview/verify.py with the parent directory. Keep Python assertions enabled. The two completed runs comprise 220 and 609 native battles, respectively, totaling 829 with 15,948 audited attempts. Original-seed repetitions are included. The test is not an estimate of ladder win rate.
