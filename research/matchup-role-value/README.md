# Matchup-role value, controlled diagnostic

## Question
Earlier public-only two-turn search rescued four losses but regressed three
wins. Equal T2 knockout margins hid different survivors. Broader sensitivity
also found fragile expected-value recommendations. This experiment isolates
the *objective* from scenario coverage: identical counterfactual native
branches, current scoring versus scoring with a direct-answer coverage term.

## Predeclared objective
For each surviving hypothetical responder and opposing survivor, calculate
the best repeatable direct-damage option using the pinned damage model,
expected fraction of remaining HP removed, KO probability, and approximate
risk of being knocked out before acting. Conditional, entry-only, sacrifice,
unsupported or charge/recharge attacks excluded. Consider actual current
forms, SP, HP, status, PP, side conditions, speed/priority, and current field
in the synthetic world. The pairwise estimate excludes partner-specific
synergies, future field setups, switching feasibility, locks/disable and
future Mega evolution. This is potential direct-answer coverage, NOT an exact
action prediction or a complete win-condition model.

For each threat, coverage = strongest response + 0.25 * second response.
Average over remaining threats. Score both sides symmetrically:
role position value = clipped native material utility + 0.6 * difference
in coverage, then clipped to [-4,4]. Native terminal values unchanged.
No species-specific bonuses or outcomes used. A unit test demonstrates
that loss of a unique answer is costlier than loss of a redundant one.
Native audit checks side symmetry and exact invariance to differing hidden
reserves/SP/random seed and a pending opposing choice. All role scoring
reads only new hypothetical battles, never an actual battle/fork.
Unsupported Commander/Illusion/Transform role states or invalid simulations
fail closed.

## Controlled experiment
- Freeze 16 outcome-balanced previously exposed training seeds from 16
  distinct families, excluding all families in the previous public-lookahead
  and recovery diagnostic panels. No holdout outcome consulted.
- Same opening baseline preview, rank candidates and up to three alternatives.
- Six reserve pairs x two independent SP profiles x two opposing ranked
  actions x two paired seeds = 48 cells per candidate. Two resolved turns;
  use identical native branches and replay continuation for both objectives.
- A = original native heuristic. B = material objective lookahead. C =
  role objective lookahead. Both B/C use same risk gate. Changed choices get
  actual, exact-seed full battle replay; identical choices share the observed
  replay, never inflate native-game counts. A must reproduce archive winner,
  selected fours and T2 KO margin. Both changes compare identical prefix.
- Research-only risk gate was fixed before results: mean advantage >= .15,
  30/48 positive cells, worst >= -1.5, average lowest 12 cells >= -.5,
  mean of each of 12 worlds >= -.1. This is a bounded downside/tail-risk
  sensitivity heuristic (intentionally not the previous strict worst-cell
  criterion); not a calibrated opponent distribution or production safety
  relaxation. Same gate applies to both objective arms.
- Exploratory promotion-of-research-only gate: role must change >=4 cases
  across >=3 families, rescue >=2 across >=2 families, >=2x rescues versus
  regressions, improve on both baseline and material search wins, and not
  degrade positive T2 material or conversion among original positive-T2
  cases. Pass only permits independent frozen validation. Production/live
  policy unchanged even if passed.
- All simulated traces, coverage answers and backups, exact decisions,
  native outcomes and reflections retained. Record abstention and gated
  and ungated objective disagreements; absence of an intervention is not
  proof of performance or validated strategic reasoning.

Limitations: exact real-world win probability cannot be inferred from
correlated hypothetical cells and outcome-balanced exposed case selection.
This evaluation does not yet credit future speed-control support, setup,
redirection or multi-Pokemon sequences; follow-up must evaluate these
separately rather than attribute every failure to one mechanism.
