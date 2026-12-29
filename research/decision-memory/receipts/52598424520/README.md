# Decision memory run 52598424520 (2026-12-29)

Native workflow completed successfully. Research gate declined; production baseline and live pause unchanged.

- 389 actually executed native games, 7,588 valid native action attempts.
- 200 original outcomes and turn-2 knockout margins reproduced; 143 eligible decision states.
- Pressure arm: 42 changed, 131/200 versus 134/200, two rescued losses and five regressed wins; conversion 68/79 versus 70/79.
- Safety-discount arm: 34 changed, 134/200, two rescues and two regressions; conversion 71/79. Selected for validation only.
- New 48 synthetic roster combinations, 96 distinct seeds: baseline 68/96, safety-discount 64/96 (four regressions, no rescues), memory 68/96 with zero interventions. All 96 recommendations abstained, and no alternative reached even one qualifying similar-roster match. The panel is not independent real-world tournament evidence.
- 76 labeled comparison entries, 68 distinct native-state/alternative pairs. Shared P/S proposals reuse matched outcomes and are deduplicated for learner votes.
- Concrete retained examples: seed 73, turn 3, Kingambit Kowtow Cleave into Mega Froslass paired with Sneasler switching to Primarina lost; either Gunk Shot into Froslass or switching to Salamence won that same-seed counterfactual. Seed 128, turn 3, replacing Salamence Tailwind with Hyper Voice while Primarina also used Hyper Voice converted a baseline win to a loss. These are examples, not global rules.
- The full end-to-end protocol was deliberately skipped because the novel validation gate declined. No live launches or promotions.
- Independent retention check: `node research/decision-memory/verify-receipt.mjs research/decision-memory/receipts/52598424520`. Raw ZIP digest and per-member hashes are in receipt.json; retained comparisons include decision-prefix hashes and action logs. Archive and validation rows remain separate, not refitted.
