# Offline Froslass learning pilot

## What changed

The [four-arm pilot](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53226645544) fixed the preview and first turn to archived g1_4 choices, then let the heuristic provide a fallback for every later decision. All 200 control replays matched their original filtered event hashes and outcomes. No live or certified policy changed.

1. Decision memory uses a hierarchy of phase, proposed action change, and whether the tactical scorer already recommended that change. A verified positive lesson can promote a converged candidate with a worst-case margin of at least −0.14. A verified negative lesson vetoes it. Lookup happens after generating a legal alternative. This is a decision gate, not a stored move or a learned neural model.
2. Post-battle review replays up to three distinct phase/action proposals for each learning game. It changes one turn at a time, checks the earlier event prefix and opposing decision, and stores both outcomes. This is structured counterfactual reflection. It does not generate natural language advice. The same opponent's repeated observations collapse to a single directional vote. Four training rosters, at least two net votes and two net games in the same direction are needed to propose a lesson. Independent verification requires three rosters and a positive signed vote and game margin. These are exploratory thresholds.
3. From turn two through the end, regular joint choices use the public view. The model compares the original action and up to three heuristic alternatives. It estimates offensive pressure, considers threats to either active slot and uses regret matching over those two scenarios. It does not simulate full hidden midgame worlds. Forced switches keep the ordinary policy. Status, switch utility, targeting, order, speed and damage are approximations. A model emphasizing direct damage can undervalue support and positioning.
4. The battle goal is recalculated each regular turn. Closing a short endgame takes precedence, followed by trading when behind, surviving a high knockout threat and applying pressure. The initial pilot logs the goal and uses phase for retrieval. The supplemental adaptive arm changes the offensive weight to 65%, 72%, 34% or 60%, respectively, with remaining weight on defense. These are design choices, not fitted optimal weights.
5. The [component runs](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/53227462423) reuse a frozen memory snapshot. They test removal of the solver, offense-only or protection-only final thresholds on the shared candidate, adaptive weighting, adaptive weighting with memory and restricting tactical changes to positively verified lessons. These diagnose the new policy components. They do not individually benchmark every historical reference or module.

## Split, verification and rollback

The seven archived tournaments were assigned before scoring by group size. Training used 78 games across 29 rosters and three events. Verification used 64 games across 16 rosters from one event. Evaluation used 58 games across 23 rosters from three events. The field was already exposed in older work, so this is a diagnostic. The verification event alone is a weak basis for generalization.

The 219 training and 184 verification probes yielded six proposals. Four passed, three negative and one positive. Two positive proposals to add protection reversed direction in verification and stayed quarantined. Some accepted keys are nested and cover overlapping evidence. Do not count them as independent discoveries. Reflection records and the versioned bank are saved beside the code. Never use a test result to rewrite that bank. A new version should undergo a fresh event-disjoint evaluation. Use A to restore the baseline or B to remove learning only. No live policy reads the bank.

## Initial comparison

| Arm | Wins / 58 | Rescued vs A | Lost vs A | Decisions changed from the local heuristic |
|---|---:|---:|---:|---:|
| A control | 31 | 0 | 0 | 0 |
| B later reasoning | 28 | 3 | 6 | 127 |
| C memory gate only | 30 | 1 | 2 | 12 |
| D both | 28 | 3 | 6 | 127 |

C still computes candidate features to retrieve lessons. It does not independently apply the reasoning override. C matched a lesson 266 times but changed only 12 choices in 11 games. D matched 235 times and changed zero relative to B. All 58 B/D filtered logs matched. The only accepted positive condition already requires a tactical recommendation. The three negative conditions concern deferred proposals. This makes D redundant with B for this bank by construction. More retrieval alone cannot add information.

## Reassessment and memory revision

The first component run had two cross-batch simulator token collisions. It was discarded from the reported component outcomes. The replacement workflow constructs the whole 174-token schedule before selecting a shard, preserves the original 58 seeds, and deterministically replaces a conflicting repeat. SHA-256 checks verify downloaded artifacts. The comparison checks exact A/B/C/D parity against the original pilot on the original seeds, unique tokens across all shards, and identical memory snapshots and schedules.

The V2 experiment is exploratory. It was designed after inspecting the first pilot. It fits the same training probes and uses the same disjoint verification probes. Unlike V1 it does not divide lessons by the recommender's prior preference. It stores evidence by goal/action, phase/action and action alone, in that order of priority. The weaker of the two signed vote proportions sets the size of the adjustment, capped at 0.25. A rejected lesson has no effect. The resulting bank is frozen before outcomes are calculated. Its six accepted entries all caution against changing an action. Three favorable proposals failed verification. Risk-only has no positive evidence to act on. The calibrated arm can veto a change proposed by the later-turn scorer.

V2 is tested on the same previously inspected matchups. Fresh simulator seeds assess stochastic variation on those matchups. They cannot establish transfer to unseen opponents.

## Results after the schedule correction

| Policy | Original wins / 58 | Additional wins / 116 |
|---|---:|---:|
| A control | 31 | 64 |
| B tactical reasoning | 28 | 62 |
| C memory V1 | 30 | 62 |
| D reasoning and V1 | 28 | 62 |
| Offense threshold | 29 | 61 |
| Protection threshold | 30 | 66 |
| Without regret solver | 28 | 62 |
| Adaptive priorities | 30 | 61 |
| Adaptive with V1 | 30 | 61 |
| Adaptive requiring positive V1 evidence | 32 | 64 |
| V2 evidence only | 31 | 64 |
| Tactical reasoning calibrated by V2 | 31 | 67 |

V2 changed 60 decisions across 45 games in the additional seeds. Compared with tactical reasoning alone, it recovered eight losses and gave up three wins. Compared with the control, it recovered twelve and gave up nine. The net effect was positive for seven opponent rosters, negative for four and neutral for twelve. On the original seeds it tied the control. This is insufficient for promotion. The comparison involved multiple policies, repeated seeds and only 23 distinct evaluation opponents. Keep the existing policy and test the calibrated candidate on new opponents.

The pilot ran 777 battles and the corrected follow-up ran 2,088. The resulting 2,865 native executions include deliberate repeats and 57,940 audited choice attempts. Superseded runs are excluded. All evaluation arms were run with learning writes disabled after the training and verification stage. Lessons persist as files and are never silently updated between matches.

## Reproduction

Run node --test research/learning-pilot/test.mjs from the repository root. The learning-pilot workflow builds the pilot and writes reflection.jsonl, memory-v1.json and evaluation.jsonl. The contextual-memory workflow runs the component comparison, rebuilding both lesson banks from the saved training and verification records. Use Python 3 with assertions enabled. Extract the learning-pilot artifact to a directory and the three context-0, context-1 and context-2 artifacts underneath a common parent. Run python research/learning-pilot/check_policy.py PILOT_DIRECTORY CONTEXT_PARENT. The checked outputs are preserved in results.txt. The versioned memory snapshots and reflection archive are in this directory.
