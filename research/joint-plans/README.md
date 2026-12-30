# Opening plan coverage

Offline diagnostic only. Frozen 12 previously exposed matchup families, balanced by prior outcome. Results are unsuitable for estimating ladder win rates or selecting a production policy.

Run build.py before the joint-plans workflow's audit and replay commands. This generates local variants of the previous runners. The original support experiment remains untouched. The selector ranks every joint action with the existing heuristic without per-slot pruning. Keep the baseline and next two control choices. Substitute at most one different option, prioritizing an absent field effect and then the highest ranked missing supporting function. A tag describes a candidate, never a reward. Veil requires observed snow here, so possible same-turn weather changes are outside the detector. Tailwind eligibility alone does not establish a speed advantage.

Each list receives the same 12 assumed opponent teams × 2 replies × 2 samples × 4 choices. Simulate shared cells once. Full heuristic enumeration adds overhead. Neither the evaluator nor any of the five risk thresholds change. The new policy cannot see previous game outcomes. This experiment measures one opening choice only.

Reproduce evidence from the joint-plans-52803764454 Actions ZIP at the workflow commit with the verifier files from this branch:

    python research/joint-plans/build.py
    python research/support-potential/retain.py "$ZIP" "$DEST" 52803764454 "$ARTIFACT_ID" e63d2f9cce6e85c07c3aaeb712503c2785d747a3
    node research/joint-plans/verify.mjs "$DEST"
    node research/joint-plans/lessons.mjs "$DEST"

The receipt uses the parent experiment's storage format. Lessons compare all control cells against the previous archive. They describe hypotheses only and are never loaded by the player.

## Run 52803764454

All 2,304 original cells matched the previous archive exactly. 576 additional cells covered one replacement per opening. Tailwind survived slot pruning in 4 of 9 eligible openings and made 0 original shortlists versus 9 trial shortlists. No Veil opening met the weather requirement. Three top alternatives changed before risk checks. All 12 additions missed the mean, positive-cell and per-world thresholds. Both shortlists chose the same single override and finished 6–6, with zero rescues and zero regressions. The performance gate failed. No promotion.

Future test: select a partner by which concrete threats change move order and which ally can capitalize. Keep a no-change option if no actionable advantage is predicted. Evaluate against untouched opponents only after development.

To restore the archived ZIP, concatenate archive parts in lexical order:

    cat research/joint-plans/archive/*.b64.* | base64 --decode > /tmp/joint.zip
    sha256sum /tmp/joint.zip

Expected SHA-256 is e5ad98894a1a85712ea7bec401e25cafd317585ee3780e66e6c4be8168109371. Use ZIP=/tmp/joint.zip, ARTIFACT_ID=18261574554 and a new temporary directory path for DEST.
