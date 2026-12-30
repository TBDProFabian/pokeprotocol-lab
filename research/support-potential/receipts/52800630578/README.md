# Verified support opportunity study
Run 52800630578, commit 679f414d278b70b29c814bfd22e5f17edf80c6e8.
Artifact 18261217157 SHA-256 97b051728745d4bc97f034844efcdc3ec0c914e3b06fa853703680f263ac4c55.

Eligibility, symmetry, public information isolation and native activation
fixtures passed. In the mirror fixture, Tailwind was a possible setup
under ordinary weather, Aurora Veil under injected native snow, and neither
was credited as unspent after both were legally activated. The illustrative
fixture predicted positive raw gains but zero discounted value under
its conservative individual-KO risk bound; no claim of actual failure
probability is implied.

All 12 outcome-balanced exposed baseline games reproduced; 2,304 complete
hypothetical branches; 13 actual native games, 293 audited decisions.
1,298 branches had at least one eligible support option and 816 had a
positive option value. Both search objectives changed exactly the same
one choice, recovered no losses, regressed no wins, and finished 6-6
(like the frozen baseline). Zero ungated best-alternative rank disagreements;
zero gated choice disagreements. Performance gate failed. No promotion.

## Reflection
The added term's mean absolute branch-score difference was 0.0094288,
maximum 0.154796. The maximum change in a candidate's paired mean advantage
was only 0.018272. The sole joint-action change was against Kingambit/
Golisopod (foe 5109): switch Rillaboom to the reserve rather than Fake Out
while retaining Mega Salamence Hyper Voice. Native T2 deficit improved
from -1 to 0; both paths lost. Not evidence of a rescue.

The key candidate-generation observation: 9 of 12 initial lead pairs
included a Pokemon knowing Tailwind (none led with Aurora Veil access).
Among all distinct *actually shortlisted* opening joint actions in their
hypothetical branch traces, not one uses Tailwind or Aurora Veil. This
inspection maps native move indices back to the frozen own lead sets. It
does not establish that every known support move was legal in every root
or that a support action would have been superior. It does establish
that the search did not compare any opening support action in this sample.

Next hypothesis: improve purpose coverage of the candidate generator
before increasing a value coefficient. Ensure a legal support-containing
joint action gets a bounded native comparison when relevant alongside the
baseline/top-scored joint actions. Compare same worlds and frozen objectives;
never force a support action. Measure opportunity cost and actual setup
sequence consequences. This is a new exposed diagnostic, not held-out
validation. Preserve fail-closed behavior and current live controls.

This study addresses only the first Tailwind/Aurora Veil opportunity
model. Future conditioning, partner investment, redirection, terrain,
dynamic win routes and uncertainty remain distinct problems. Raw branch
traces, native replays, exact panels and full receipts retained.
