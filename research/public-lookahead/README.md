# Public-only opening lookahead (research)

The previously evaluated memory/Reflexion/purpose and recovery policies are not promoted.
This study isolates an alternative turn-one decision mechanism against the exact archived
Froslass candidate and baseline heuristic. It is not a certification or live-launch workflow.

## Information contract

- Real input is the player's View and its baseline legal joint action. No DecisionContext,
  real battle, underlying serialized state, actual opponent four, pending opponent action,
  actual hidden SP, or real RNG seed is passed to the sandbox.
- Use an explicit allowlist of own brought sets/state/legal actions, OTS, revealed enemy state,
  and field/side conditions. Opponent EVs in the projection are zero, not observations.
- Two deterministic hypothetical four-Pokemon selections cover the four unseen OTS reserves.
  One uses the pinned blind spread assumption; the other uses an illustrative legal bulky
  spread (32 HP / 17 Def / 17 SpD, not a claim about tournament prevalence).
- Native battle reconstruction is limited to supported full-HP turn-one roots. All compared
  public features, including the legal action set, must exactly reproduce. A mismatch,
  invalid sandbox choice, or unresolved horizon abstains; no default fallback.
- Differential fixtures vary hidden opponent selection/SP/RNG and whether a move has already
  been committed by the far side. They must give identical projected roots and complete search
  results. The audit separately checks whether the legacy fork retains hidden reserves and a
  pending choice. These fixtures do not prove generic or later-turn information integrity.

## Frozen engineering choices

- Evaluate the baseline plus up to three other heuristic-ranked native legal joint actions.
- Two hypothetical four-mon/spread worlds, two opponent heuristic actions and two paired random
  seeds per world. The opponent's actions are generated anew from each hypothetical board.
- Score after one and two resolved turns, with deterministic heuristic continuation and forced
  replacement resolution. Position utility is the existing Pokemon-unit metric, clipped
  to [-4,4]. Both horizons use the same branches.
- Change only if a candidate gains at least 0.15 average material-equivalent units, beats the
  baseline in five of eight cells, has positive mean in both worlds and worst cell >= -0.5.
  These correlated cells are not a confidence interval or the true opponent distribution.
- Outcome-balanced 24 previously exposed training seeds, one per roster family (12 losses,
  12 wins), never the held-out outcome corpus. Exact baseline preview and T2 KO margin and
  winner must reproduce. A/B native replay only if a change is recommended.
- The exploratory gate requires at least 8 interventions across >=3 families, >=3 losses
  rescued across >=3 families, at least twice as many rescues as regressions, improved
  overall wins and no degradation in early positive material/lead conversion. Passing
  permits independent frozen validation only; it does not promote a policy.
- The one-turn comparison is diagnostic on simulated branch judgments, not a separate
  native full-battle policy arm. The A/B contrast is two-turn policy vs baseline.

Limitations: this considers only a tiny subset of possible moves and hidden worlds;
paired seeds reduce but do not eliminate RNG confounding. The simulator-based utility
is not equivalent to win probability. Full-game effects cannot be attributed to a
particular tactical mechanism without reviewing the trajectories. Nothing here changes
preview, team, production policy, deployment, live controls, or data-age certification.
