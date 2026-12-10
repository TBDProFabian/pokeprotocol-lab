# Replay calibration and paired preview comparison — Assignment 004

This is the independent preparation for A08, A13 and A16. The production decision policy and the historical Commander and Chimera fixtures are unchanged.

## Replay preparation

`replays.py` accepts an immutable local manifest of public or consented protocol files with a content hash, M-D tier, source, date, event and two pseudonymous participants. It rejects private and mixed visibility records, cross-split participant/event overlap, relabelled copies and non-M-D tiers. Split boundaries and the analysis corpus are frozen before fitting. Decision-time snapshots retain only previously visible state; move executions are labelled observations of later events, with legal joint actions, bench, stat points and hidden effects marked unknown. Fitting estimates a train-only marginal lead-choice prior. Held-out imitation quality measures correspondence with human opening choices separately from win-rate evidence.

No human replay corpus was available in this environment. Regressions use synthetic protocol fixtures and do not demonstrate human predictive accuracy.

## Promotion study

`paired.py` preregisters the opponent field, policy hashes, common seeds, side swaps, event count, minimum practical effect and p95 latency bound. Every comparison requires a complete paired control/candidate/A-A grid with valid terminal results and zero invalid actions. The interval resamples event and seed blocks. The independent holdout ledger rejects reuse of a covered event. Review eligibility requires observed holdout evidence rather than training or synthetic results. A team promotion study can preregister the evolution journal's control and candidate executable IDs via `executables`. Every job must carry the matching executable ID. The review report exposes the verified pair for the manual evolution decision.

The bounded native experiment compares the existing heuristic with a public-information tie-break candidate restricted to legal lead pairs inside the same bring-four. It checks hidden spread invariance and that submitted preview choices were accepted and match the native battle roster. Actual Commander activation is reported separately. No artificial diversity target is applied.

Two offline diagnostics ran for 36 battles each. The candidate changed zero opening pairs for both controls and had a zero paired outcome effect on these fields. A/A, native preview, and validity checks passed. The candidate added no demonstrated competitive strength and is ineligible for promotion. See [Commander](evidence/commander/comparison.json) and [Chimera](evidence/chimera/comparison.json).

## Reproduce

Run `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'`. The focused fixtures are `test_competitive_replay.py` and `test_competitive_paired.py`. To rerun the native diagnostics with a prepared pinned Champions Lab, run from this checkout:

```bash
python3 -B -m research.competitive.run_preview /path/to/champions-lab /tmp/new-commander-preview
python3 -B -m research.competitive.run_preview /path/to/champions-lab /tmp/new-chimera-preview --team arena/chimera-control.txt
```

Use `python3 -B -m research.competitive.replays --help` and `python3 -B -m research.competitive.paired --help` for the local corpus and study CLI. Shared fidelity and persistent evolution contracts are required before actual human calibration or observed-field adoption. Synthetic data must remain separately labelled. This work ran no Arena activity.
