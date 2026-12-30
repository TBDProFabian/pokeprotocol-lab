# Recovery consensus diagnostic: 52657482168

Artifact 18201268102 byte-verified, full native evidence retained.
40/40 historical baselines reproduced (20 prior losses, 20 prior wins,
40 distinct source roster families), 47 native games and 975 audited attempts.
Seven interventions, all behind: four in losses (both lost), three in wins (two
both won, one regressed). Zero rescues. Baseline 20/40, candidate 19/40;
outcome-balanced diagnostic, not a representative win-rate. Three interventions
changed both slots, one included a Mega action, zero included a switch.
55 behind requests scanned: seven qualified, 48 no consensus improvement.
Immediate net KO sum fell by three; early lead count/conversion unchanged.
Gate failed; no promotion, no live launch, no fresh holdout.

Contrastive example: turn 2, Kingambit Sucker Punch into Dragapult unchanged,
Salamence Mega Protect -> Mega Hyper Voice against Mega Charizard Y and
Dragapult. Modeled mean score delta +0.1945; original assumed delta -0.0935,
fast scenario -0.0959, physical bulk scenario +1.0706 dominating mean.
Actual native alternative lost Kingambit during Heat Wave after Dragapult's
KO while baseline Kingambit survived (recorded terminal win vs loss).
Do not assert Protect itself saved Kingambit: paired choices can alter RNG
consumption and downstream turns. This is an unresolved mechanism, not a
certified tactical rule. Repeated seeds across the same decision state would
be needed to establish robustness.

Next research should move from one-turn static scoring to information-safe
lookahead of consequences and board trajectories, with explicit differential
public-view tests, hidden bench/HP/choice invariance, and counterfactual
decision-state variance checks. No existing search-fork adoption before
that audit, no further threshold tuning on exposed benchmarks, no production.
