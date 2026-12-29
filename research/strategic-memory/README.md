# Strategic memory: controlled ablation and versioned retrieval
The V2 experiment (52571816530) completed 200 valid native replays, scoring 132 vs prior V1's 134. The launch gate rejected the change (largest event drop 25 points); production and live policies were untouched. Persisted V2 evidence in `v2-archive.json` binds the artifact digest, team, field, source versions, each replay, chosen four/lead, actual Mega, KO margins, scores, and reasons. It contains simulated tournament-sheet observations only, not private live data.

## Isolation and learning
Use the exposed weekend field only as training/diagnostic. Four fixed matched arms use identical opposing V1 selections, seeds, team, and legal native evidence:
- A: V1 preview and previous turn policy. Reproduce all 200 reference outcomes and early KO margins.
- B: V2 joint preview within the previously sampled four and Mega route, previous turn policy.
- C: V1 preview and V2 turn policy.
- D: B plus C.
Full V2 evidence remains archived, not silently promoted.

Before any ablation results are inspected, freeze 48 new legal synthetic rosters from the original training-fold sets. Exclude base-species rosters in weekend training/development/holdout and earlier archived sheet/top-half collections; allocate 96 unique native seeds disjoint from training. These are **novel combinations**, not fresh independent real tournament data.

The advisor trains on the 200 matched diagnostic rows. Inputs are versioned team, field, policy and code hashes plus visible opponent-sheet species/abilities/items/moves. Retrieve the 16 most similar public rosters, one vote per roster; require at least 8 neighbors and 3 event groups, mean paired lift >=10 points, 5 positive rosters and at least twice as many positive as negative. Abstain to A if unsupported. Never look up an actual opposing selection or held-out result. The decision layer is intentionally narrow: choose a tested policy arm, not arbitrary specific moves or unexplored plays.

Run the frozen fixed arm and learned advisor against A on the fresh synthetic panel. No holdout fitting or retry to select a better policy. An eligible fixed arm must match or exceed 134/200 and no event drop >15 points on the exposed panel, then match or exceed A on the novel synthetic sheet panel. If it passes, stage that fixed arm in the ephemeral runner and repeat the entire symmetric Discovery protocol with existing certification rules. The advisor is evaluated independently; it is not silently promoted or applied to different teams. Real roster/event-disjoint tournament certification and private historical live archive ingestion remain separate tasks.

## Persistence
The workflow emits the fitted model, full training and validation receipts, frozen generated panel, new gate, raw native replays, and incremental evidence. Commit verified compact model/receipt to Git after reviewing the result (runner intentionally has read-only contents permission). This is repeatable, append-only research evidence with strict duplicate rejection; do not assert a model has learned if it never makes a supported non-baseline recommendation. Do not store live opponent identities, credential material, or vault contents.
