# Verified result — public-only two-turn search

- GitHub Actions run 52669689294, commit aed40b438506273a29479d7b871da35218d7fb9b.
- Artifact 18206463046, SHA-256 cae535c53100d8f3e355b3928ffe15bb66494b1bb5248b691ffa382acb7c2d9a.
- Native audit compiled successfully: legacy fork contains different unrevealed reserves under
  identical observable roots, and contains already pending opposing move choices. Two public
  differential fixtures gave identical reconstructed search outputs (32 branches each).
- Exact archive reproduction: 24/24 full-game baseline outcomes, selected fours and T2 KO margins;
  all 24 roots supported and reconstructed. 768 hypothetical branches. 31 full native games,
  613 audited native submissions, zero replay rejects/recoveries/defaults/fallbacks.
- 24 exposed, outcome-balanced cases (12 old losses, 12 old wins), 24 families. Two-turn
  recommendations changed 7/24, rescued 4/12 losses and regressed 3/12 wins. Baseline 12/24;
  two-turn 13/24. Positive T2 material increased 8 to 11, but wins among the original
  baseline-positive-T2 cases fell 7 to 5. Gate **failed**, no promotion.
- One-turn shadow qualified 3 cases; two-turn qualified 7; the recommended action/abstention
  disagreed 6 times. This is a comparison of branch judgments, not a native one-turn win rate.

## Post-run reflection (descriptive, not a new validated rule)

| Opponent | Outcome | Cumulative KO margin by T2, A -> B | Own fainted by T2, A -> B | Enemy fainted by T2, A -> B | Same one-turn recommendation? |
|---|---|---|---|---|---|
| 5089 | rescued | -2 -> -1 | Primarina, Kingambit -> Primarina | none -> none | yes |
| 1091 | rescued | -1 -> +1 | Salamence -> none | none -> Regidrago | no |
| 1103 | rescued | -2 -> +1 | Salamence, Rillaboom -> Rillaboom | none -> Whimsicott, Basculegion | yes |
| 1115 | rescued | 0 -> +1 | Sneasler -> none | Regidrago -> Regidrago | no |
| 1086 | regressed | +1 -> +1 | none -> none | Raichu -> Dragonite | no |
| 1120 | regressed | +1 -> +1 | none -> Salamence | Regidrago -> Golisopod, Regidrago | no |
| 5062 | regressed | 0 -> 0 | Sneasler -> Primarina | Archaludon -> Archaludon | no |

All four rescues improved the T2 KO margin; all three regressions had the same T2 net KO
margin as baseline but different identities of the fainted pieces. E.g. versus Golisopod /
Regidrago, the candidate was up one by T2 in both branches, but lost its Mega Salamence
to Dragon Energy in B while A retained it. Against Archaludon / Kingambit, switching
Salamence to Primarina on T1 instead of Protect gave up Primarina rather than Sneasler
by T2. These are observed trajectory differences, not proof that a specific exchange
caused the ultimate result; changing an action can change subsequent RNG/choices.

Hypothesis for next test: role- and matchup-sensitive evaluation of remaining pieces
and continuation plans, rather than treating HP and faint counts as interchangeable.
The current objective already has minor status/boost/field terms, but has no explicit
surviving matchup-role coverage. Separate two-turn vs one-turn agreement is also worth
examining: both agreed rescues had no observed regressions in these seven changes, yet
two other genuine rescues were two-turn-only. Do not induce an agreement veto from this
outcome-exposed panel. Do not overfit to these opponent IDs or stochastic trajectories.
Use a new frozen diagnostic and independently verify any improvement before promotion.

The sandbox is deliberately turn-one only. Counterfactual opponent bench and stats
are hypotheses, not observed. Existing production, certification and live safeguards
remain untouched.
