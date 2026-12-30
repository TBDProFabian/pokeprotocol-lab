# Workflow and contrastive reflection memory (research only)

Original AWM- and Reflexion-inspired deterministic implementation, not imported
third-party code or an LLM agent. Purpose: improve logic, recall and measured
decision quality before expanding simulation volume. Prior validated tactics
and live policy are untouched.

## Workflow
1. Verify native receipt 52612274993 and exact historical fact rows. Only the
   880 exposed training scenarios are supplied to fitting. No original validation
   outcomes are used by either learner or evaluator.
2. Reflect on each distinct isolated tested choice (both wins, both losses,
   rescues and regressions). Store public decision-time actor and unchanged
   partner, conditional damage/speed/threat facts, terminal pair outcome,
   unresolved hypotheses and uncertainty flags. The paired intervention
   changed only one decision, but a calculator estimate does not establish the
   reason an outcome changed. Unsafe interactions are retained for review but
   are not eligible for ordinary workflow transfer.
3. Induce the mechanism-specific procedures (Protect, speed control, setup,
   retarget/coverage/offense). Exact model groups selective mechanism guards;
   graded model groups typed opportunities and compares relevant facts with a
   fixed weighted distance. Conditions including major volatiles, unmodeled
   conditional actions, shields, priority blocks, friendly fire, score
   neighborhood, status, Trick Room and possible opposing Mega state constrain
   transfer. Other specific move classes preserve known conditional/secondary
   effects. Setup distances require identical actor boost stages. Conditional
   damage numbers are estimates, not calibrated probabilities.
4. Match a legal native candidate and unchanged partner. Family-balanced
   evidence needs three roster families, two independent positive source
   events, >=2 positive families, >=2:1 positive/negative and mean >=.20.
   Qualifying opposite evidence vetoes. Abstain otherwise. These are
   research recommendations only, not battle actions or a production adapter.
5. Grouped retrospective evaluation: exclude every row of the test roster
   family, then repeat excluding the entire source event. Compare choices
   against the unchanged baseline and old strict fact memory on identical
   archived paired outcomes. Gate >=12 changes, >=3 families, >=2 events,
   >=3 rescued losses, >=2:1 rescues/regressions, improvement overall and no
   loss of favorable early lead conversion. Both grouped checks must pass
   before considering a fresh native panel. The graded experiment was designed
   after observing the first exact diagnostic; neither is independent external
   validation. Never use these exposed fold outcomes to claim certification.
6. Retain both exact and graded model, complete out-of-fold records and
   contrastive review as immutable hashed compressed files, reproducible by
   offline script and CI. The review contains a resumable status checkpoint.
   No simulator execution or third-party installation required for this stage.

## Results
- Existing native source: 880 reproduced training scenarios (68 roster
  families, 7 source events), 334 distinct compared transitions, 310 eligible
  decision states. No new battles.
- 334 reflection records; 20 rescues, 31 regressions, 260 both-win and 23
  both-lose. 148 examples satisfy ordinary mechanism safety guards; 186 are
  still retained but excluded from routine transfer. 51 changed-outcome
  episodes have explicit contrastive tradeoffs and unanswered diagnostic
  questions in the review.
- Exact workflow: 246 groups; 16 family-held-out states matched a workflow.
- Graded workflow: 67 groups; 95 family-held-out states matched a group,
  73 had actual in-radius evidence. Maximum neighborhood support 7 families,
  but only 1 positive source event. Event-held-out: 87 matched groups, 67
  with actual neighbors, 6-family maximum, 1 positive source event maximum.
- Neither learner changed any of 880 decisions in either grouped evaluation.
  Baseline and candidate each 583/880 wins, 298/334 favorable early lead
  conversions. Neither gate passed. No promotion, no fresh native holdout,
  no live authorization, no acceleration benchmark.
- Key limitation: previous isolated P/S variants only examine favorable turns
  3-6 and a narrow ranked action neighborhood; switches, Mega on the
  intervention turn, team preview and decisions while behind are not covered.
  The archive contains more regressions than rescues. Better retrieval has
  increased support coverage but cannot invent useful counterfactuals.
  Next: design failure-directed candidate generation upfront, broaden
  decision coverage by purpose, and only use a small independent native test
  after retrospective checks. No more volume for its own sake.

## Reproduce
From repo root:
```sh
node research/tactical-fact-memory/verify-receipt.mjs research/tactical-fact-memory/receipts/52612274993
node --test research/workflow-reflexion/test.mjs research/workflow-reflexion/test-graded.mjs
node research/workflow-reflexion/evaluate.mjs /tmp/workflow-reflexion-exact
node research/workflow-reflexion/evaluate-graded.mjs /tmp/workflow-reflexion-graded
node research/workflow-reflexion/review.mjs /tmp/workflow-reflexion-exact /tmp/workflow-reflexion-graded /tmp/workflow-reflexion-review.json
python research/workflow-reflexion/retain.py verify /tmp/workflow-reflexion-exact /tmp/workflow-reflexion-graded /tmp/workflow-reflexion-review.json research/workflow-reflexion/receipt
```
All output directories and review file must not already exist (intentional).
