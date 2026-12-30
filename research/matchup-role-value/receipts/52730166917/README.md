# Controlled matchup-role study — verified
Run 52730166917, commit ed6405e26c0c5d599a1fda6423ef3c42cb545c89,
artifact 18231323960 SHA-256 429c93872417071bdbeb6db5130a25941e528a50cf27a64357c8af9340ee82a6.

Native information-isolation and score-symmetry fixtures passed (192 branches
per fixture recommendation). Pure unique-answer/redundancy and risk-pairing
tests passed. Exact baseline preview, T2 KO margins and outcome reproduced in
all 16 prior exposed cases (16 families; prior lookahead/recovery panel families
excluded). 15 supported roots, 2,880 successful hypothetical branches, 19 full
native games, 400 audited native submissions, no native rejects/defaults/fallbacks.

| Observed metric | A: baseline | B: material search | C: role search |
|---|---:|---:|---:|
| Wins (8 exposed losses + 8 exposed wins) | 8 | 10 | 10 |
| Changes | 0 | 3 | 2 |
| Rescues | 0 | 2 | 2 |
| Regressions | 0 | 0 | 0 |
| Positive KO margin at T2 | 6 | 6 | 7 |
| Wins among originally positive T2 cases | 4 | 4 | 4 |

Both search arms rescued the same two losses. C abstained from the one extra
B change (still a win). Two roots changed ungated best-candidate rankings;
one actual gated decision differed. Role gate **failed**: insufficient changed
cases, no incremental wins over B. No production/live promotion. This does
not establish improved general win rate, and the new formulation/risk gate
was not a pure comparison to the prior 24-case experiment.

## Reflection with exact evidence

- 1074 vs Froslass/Sneasler: both replaced Kingambit's Sucker Punch target
  while keeping Sneasler's Fake Out into the opposing Sneasler; original
  lost Kingambit by T2, both alternatives retained it and won. All 48 paired
  cells favored the shared choice under both objectives.
- 1098 vs Staraptor/Metagross: both shifted Mega evolution from Salamence to
  Froslass, targeted Metagross with Shadow Ball and used Salamence Hyper Voice.
  Native alternative KO'd Metagross by T2 and won, initial branch lost.
- 1099 vs Alolan Ninetales/Rillaboom: material changed Sneasler Protect to
  Fake Out. Both actual paths won, but the change lost Sneasler instead of
  KO'ing Rillaboom by T2 (KO margin +1 -> -1). C declined the change. Its
  lower-quartile mean was -.518 vs -.455 for material, against threshold -.5,
  despite a better overall role objective mean. In one synthetic world,
  Rillaboom remained a strong answer to Primarina and Kingambit's direct
  answer strength vs Basculegion and Sinistcha was lower; coverage delta
  worsened -.364, giving role delta -.984 vs material -.765. This is one
  hypothetical branch, not a causal explanation for a game outcome.
- 1096: fail-closed 'unsupported role state' before a single complete grid
  cell. Opponent OTS includes Dondozo/Tatsugiri Commander. The public-only
  hypothetical states can combine them even though the observed baseline
  opening did not. Do not count Commander Tatsugiri as an ordinary present
  actor. No native error and no policy change; scope intentionally excludes
  coupled Commander, Transform and Illusion role states.

## Next engineering steps

1. Investigate *actor availability and dependencies* separately from generic
   direct-answer coverage. Validate Commander as a coupled, temporarily
   unavailable passenger with a latent future role; avoid treating speculative
   entry conditions as known. Keep fail-closed boundary until verified.
2. Evaluate future utility of support actions (speed control, weather, screens,
   redirection, disruption) separately; current role score is direct offensive
   coverage, not a complete strategic objective.
3. Keep B/C paired across new frozen cases and calibrate risk separately.
   No thresholds chosen from this exposed outcome sample. Only a new passed
   independent roster-disjoint validation may justify promotion.

Full raw native logs, search traces, coverage answers/backups, panel and
reflection records are checksum-verified in the receipt.
