# Decision-level memory and lead conversion
Prior V1 reference: 134/200, 79 material leads after turn 2 (70 wins and 9 losses). Several losses involved passive turn-three speed control while an opposing threat remained; this is a hypothesis, not causal proof.
 
## Isolated native intervention
Hold both original V1 preview selections, exact team, native seed, prior turn engine, and opponent fixed. Reproduce every original win/loss and early knockout margin. At the first public favorable normal move request on turns 3–6 (own material lead, or equal material and at least half-Pokemon conservative HP lead), record the heuristic's actual RNG-selected legal joint and legal ranked alternatives. Preserve the normal RNG draw; switch **only that one joint** for a tested alternative. Verify identical pre-decision native trace and state. Same native choices are reused explicitly, not counted as separate executions.
- A ordinary policy.
- P reweight existing ranked evaluation toward immediate offense and away from extra support.
- S reweight defensive cost. Both remain inside a fixed original-score tolerance and must beat the original under their respective objective. No change to rules, roster, preview, or rest of the battle.
 
Memory stores the individual baseline and alternate joint actions as actor/move/target species/Mega or switch species, public state, paired outcomes, original evaluation, roster and event. The advisor only compares matching concrete actions in compatible public states, one vote per distinct roster. Require 3 rosters, 2 events, 2 positive rosters, at least twice as many positive as negative, mean paired lift >=20 points; otherwise abstain. Sparse evidence is a valid result. No hidden spread, real future rolls, opponent unrevealed identities or live data are used.
 
Freeze 48 additional novel *synthetic* combinations from the frozen training sets BEFORE ablation; exclude prior archived base-species rosters and the previous synthetic panel. 96 new native seeds. Fit only on 200 previously exposed rows. The held-out synthetic states evaluate the frozen fixed intervention and decision advisor; never re-fit on validation. 
   
The fixed-arm gate retains nonregression (>=134 wins, no event drop >15 points), additionally requires better conversion of the original T2 material leads. The novel-stress gate requires at least one actual intervention and aggregate nonregression. Only if both pass, run full symmetric Discovery protocol under an isolated fixed arm; existing certification gates remain intact. The advisor itself remains experimental and does not change live behavior. New synthetic combinations are not independent real tournament evidence.
 
Persist validated model, exact decision comparisons, frozen novel panel, gate and provenance in Git. Raw native traces and replays remain 90-day workflow artifacts. Never merge or authorize live competitive use from this study alone.
