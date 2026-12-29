# Tactical fact memory receipt: 52612274993

Native research completed successfully at 54eefae06b45b70fc9ba37181a9095702962a5b1.
Artifact 18182758343 SHA-256 is verified. Model, exact fact-conditioned rows,
frozen panels and compact native prefix proofs are retained here. The receipt
verifier reconstructs the model, decisions, recommendation counts and gate.

- Historical baseline reconstruction: 880/880 games (original preview and early
  KO margin verified), 68 source families. 310 eligible states; 334 distinct
  within-state paired alternatives, 160 concrete pattern keys. 20 rescued
  losses and 31 regressed wins among these unique alternative trials.
- Native executed games: 1,414; valid audited attempts: 28,629.
- Fresh synthetic holdout: 200 seeds on 100 novel rosters; 135 baseline wins,
  135 memory-policy wins, zero interventions. 76 eligible states; 59 exact
  action matches, only 4 compatible-state matches; maximum family support 1.
  Near 90/136 and diffuse 45/64 wins; 77/86 favorable early lead conversions.
- Research gate: FAILED (insufficient support/interventions). Engineering job
  succeeded. No production promotion, live authorization, or threshold change.
- Training-only diagnostic (not a new learner): among 334 comparisons, 224
  shared a concrete pattern key with another roster family but only 2 had
  another-family compatible tactical states. Max other-family support 1;
  zero leave-family-out qualifying cases. 30 pattern keys had three or
  more families before tactical compatibility. Thus the conjunctive feature
  matcher fragments evidence even inside training. Future work should test
  mechanism-specific features/ablation inside training, freeze a new model
  and use a new independent synthetic panel. Do not tune on this holdout
  or interpret estimated KO probabilities as observed frequencies.
- Separate acceleration investigation: Pikapro's main-branch oracle package
  (blob 268e3bced3f4ae08009cad0d69d151a9a623435f) currently pins Showdown
  7aa073fb2e466ad984fa24619312f87e42543a46; our M-D migration contract pins
  fa76963dc18f29769c412915476caec2864aff5a. This is a concrete parity risk,
  not proof of divergence. Pin a candidate version, compare equivalent data,
  legal choices and exact seeded replay traces, and only then measure speed.
  No Pikapro installation, benchmark or integration took place in this run.
