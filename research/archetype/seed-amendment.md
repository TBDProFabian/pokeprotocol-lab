# Seed amendment 1

The v1 schedule failed its global collision check during Reina antimeta fitting.
Reina current had already finished (70 baseline wins, 69 experimental, 7 gains,
8 losses in 140 pairs). Discard the incomplete study. A schedule-only scan found
594 distinct native tuples across 606 coordinates. All 12 collisions crossed profiles.

Before restarting, enumerate every coordinate in protocol order (Reina current,
Reina antimeta, Kaede current, each in fit, validation, test and source order).
Keep the first native tuple. For subsequent collisions append |retry|1, |retry|2
and so on to the original seed string until the first unused tuple. Use the
resolved string for both player seeds and all arms. Require exactly 12 repaired
coordinates, 606 distinct native tuples and 1,212 unique player seeds before play.
Restart all three profiles. Require the original Reina result to reproduce.
The folds, gates, comparisons and endpoints remain frozen. This amendment
followed partial outcome exposure, so treat the replay as exploratory.
