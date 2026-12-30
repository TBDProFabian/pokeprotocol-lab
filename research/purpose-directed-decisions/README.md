# Purpose-directed decision research

The previous AWM/Reflexion work improved retrieval but did not earn a policy
change. Prior near-neighbor variants rescued 20 losses and regressed 31 wins.
This experiment changes **candidate generation**, not the evidence threshold.

- Decision-time scope: regular doubles move requests on turns 1-10, including
  opening, behind, even/uncertain and ahead. Classify count advantage first;
  equal-count public HP is an interval, never hidden opposing HP. Audit skipped
  requests. Team preview and the original native heuristic remain fixed.
- One proposed intervention per seed at the first qualifying request, with
  exactly one changed slot and unchanged partner; use native ranked legal
  moves only, score tolerance .10 instead of .35. No forced change. Opponent
  hidden stats/HP never enter the facts. Switch, pass, Mega that turn, unknown
  move classes, special/uncertain interactions are bounded limitations, not
  purportedly solved. Opposing target switches/Protect and probabilistic choices
  remain unmodeled.
- Purpose-specific proposals: credible first KO (sampled assumptions; move
  order vs known damaging threats and no loss of prior credible KO), avoid
  overlap (partner already has sampled KO and changed attack offers progress
  elsewhere), Protect with progress (credible incoming KO threat before the
  original action; partner retains independent damage; modeled defense gain),
  restore speed (Tailwind not active, not Trick Room, setter safely ahead and
  partner gains modeled normal-speed order). Conditional attacks, shields,
  priority blocks and other uncertainty are guarded, not treated as certainty.
  This is a conservative hand-authored proposal function, not a trained policy.
- Freeze 40 novel legal synthetic rosters with 80 unique native seeds (24 near
  parents round-robin across source events, 16 diffuse disjoint donor pairs).
  Exclude all prior roster and seed references including the fact-memory panel.
  Freeze before evaluating. No old held-out outcomes are read for fitting;
  no fitting is performed. Compare unchanged baseline to at most one exact
  paired intervention with identical seeds, selected four and verified prefix.
- Gate retains >=12 changes, >=3 families, >=3 rescued losses across >=3 families,
  >=2:1 rescues/regressions, overall improvement, no decline in T2 positive
  margins or favorable early-lead conversion, and no subgroup regression.
  No gate tuning or promotion on this panel. Even passing is synthetic research
  only; no live approval. Retain all positive, negative and neutral reflections
  separately from proposed causes, with full native evidence.
