# Assignment 009 observed competitive evidence

The original Windows archive remains on evidence branch `evidence/md-2026-12-11`, commit `bb12201842d053e4656adfcde81deda93a8fcfb1`, SHA-256 `ca6ff0c864715a8780378bfd0dd4d45a09c9f1790efc0a3c2725e694bdf5558a`. The verifier replayed the raw listing pagination and matched all 173 original URL and SHA-256 receipts. The archive contained 86 listings, 1,821 top-half rows across all formats, and 1,796 six-slot sheets before eligibility checks. Nothing was retrieved from the live tournament endpoint.

The old converter admitted six listings. Its conflict regex matched ordinary words such as “my” and “mi” and mistook “Single Elimination” for a Pokémon battle format. The repaired converter admitted 47 from archived positive rules, with 919 prospective top-half six-slot sheets. It rejected 39 listings, including 27 with contradictory or custom rules, nine without an affirmative M-D label, and three out of scope or unfinished. A further 29 of the 47 lacked defensible completion evidence. The archive has full file coverage. Completion of each tournament is a separate question. Some API standings include unranked drops and lack explicit finish status, so the observed field excludes those events under the existing gate.

The remaining 18 tournaments supplied 404 top-half rows. Native validation rejected 89 rows. Of the 315 validated occurrences, 37 were quarantined for cross-split composition overlap. Exact-build deduplication retained 261 executable builds representing 278 accepted sheets. The splits are 215 training, 21 development and 25 holdout. All executable builds use inferred Stat Points. See [source ledger](intake.json) for every exclusion and occurrence aggregate. No synthetic opponent filled a gap.

## Measured training metagame

The 1% filter uses the 231 accepted training-sheet occurrences with preserved duplicate source appearances. The denominator is sheets for species and appearances of a species for its recorded moves, abilities and natures. Unseen sets remain unmeasured. Rillaboom appeared on 168 sheets (72.7%), Heatran on 117 (50.6%), Sneasler on 97 (42.0%), and Primarina on 76 (32.9%). Froslass and Raichu each appeared on 65 (28.1%). These are this intake’s training shares and are not ladder-wide estimates. The competitive mutation track uses these measured admissions. The separate exploration track does not apply them as a legal roster ban. This bounded campaign proposes sets from the archived training pool and does not exhaust all legal combinations.

## Observed-composition simulation

All 1,350 baseline games were valid. This includes 430 side-swapped field-vs-field games, giving each training build one reproducible training opponent (limited schedule rather than an all-pairs matrix). Each named build also played 84 development games and 100 held-out games, pairing two seeds and both sides per opponent. Three checkpointed campaigns ran 128 training and 84 development battles apiece (636 total) and each reached review. An additional 600 held-out games evaluated frozen campaign builds. The separate 336-game Corviknight optimization used development only. These are simulated outcomes against observed sheets and inferred spreads.

### Reina

Curly, Sash Raichu Y and the requested Occa Corviknight replacement scored 52/100, 37/100 and 45/100 on holdout respectively. On single-target Ground compositions the scores were 37/72, 26/72 and 35/72. On spread-Ground compositions they were 11/20, 4/20 and 5/20. The groups overlap when a team carries both types. Corviknight retained the specified Iron Head and all five other sets. The raw rows retain actual Tailwind, Roost and Iron Head selections and Commander and Mega use. They do not isolate the causal value of move timing. The independent frozen Commander challenger scored 54/100 against Curly’s 52/100. Keep Curly as control.

Development item/spread tests scored 46/84 for both Occa and Rocky Helmet, 41/84 for the Speed redistribution, and 40/84 for the special-bulk redistribution. Leftovers failed Item Clause before play because Dondozo already holds it. Keep Occa as the conservative experimental item. In isolated level-50 rolls, one training-panel Heatran Heat Wave case hit 186–218 before Occa against 205 HP. The report includes nominal berry-adjusted rolls and native Speed; this isolates the hit and does not model doubles spread reductions, field effects or berry denial. No optimized item or spread earned a promotion claim.

### Kaede

The original and combined Discovery sets scored 45/100 and 44/100. The competitive campaign challenger scored 64/100 against its frozen tournament incumbent’s 60/100. The exploration challenger scored 40/100 against its original control’s 45/100. The held-out panel includes the complete first-place Hydra composition of Tyranitar, Salamence, Rillaboom, Milotic, Excadrill and Heatran. The competitive challenger is the strongest evaluated Kaede build in this run. A single bounded campaign on inferred spreads has not passed the independent statistical promotion gate. [Exact experimental import](discovery-competitive-challenger.txt)

## Arena issue #62

The prior run authenticated both accounts and failed at owner-pause confirmation. The requested public protocol document returned HTTP 403 here. The logs establish the failed stage but not the actual server text or state. The new default diagnostic workflow option authenticates and publishes fixed popup category, multiplicity, encoding and scope without sending a team. It keeps the exact positive gate for future reconnect validation. It stores no raw message, hash of message content, identity or credential in the diagnostic payload. The existing owner attestation remains required.

With separate authorization, the owner can run the manual diagnostic-only workflow while both cards remain paused. The next useful evidence is the category receipt from each bot and an official protocol fixture or confirmed pause field if the response is still unknown. Do not use an unknown or “pause-like” receipt as authorization. No live Arena contact occurred in this assignment.
