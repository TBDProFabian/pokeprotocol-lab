# Offline decision tools

This is an optional analysis layer for the joint-plans experiment. It adds no dependency, network access, learned weights, live hook or production authorization. The algorithms are local implementations inspired by the papers and projects below. No third-party engine or model was installed.

Run `bash research/decision-tools/check.sh` from the repository root with Python 3 and Node 24. The script rebuilds the generated research runners, checks the ZIP digest, verifies the parent experiment, tests malformed data and compares the replay report byte for byte. The branch workflow also prepares the pinned M-D environment and runs native.mjs.

## Interfaces

After building the prior research runner, call analyzeOpening(view,baseline,dex) to obtain the existing research proposal with diagnostics disabled. Passing 'shadow' as argument four adds a separate diagnostic. The caller still owns the original proposal. There is no path from diagnostic weights to choice submission. The adapter requires a supported opening. A missing portfolio yields unavailable and inconsistent grids yield invalid-evidence. An unknown mode is an error.

Each shortlist has four choices. For each of twelve hypothetical reserve/spread combinations, average the two matched samples per reply. Both players use regret matching. Our player has a single strategy across all scenarios. The opponent has two replies per scenario and can condition on its own team. Scenarios are uniformly weighted. This limited model cannot estimate true opponent frequencies or solve the whole battle. The gap bounds best responses in this restricted zero-sum model only. Stop at a power of two from 32 through 1024 when the gap is at most 0.01 score units. An unresolved result is explicitly marked. This budget controls arithmetic on saved outcomes, never the native rollout count.

The review index uses an exact version and purpose combination. It excludes the same root and family, keeps one record per family and returns up to three contrasting or high-downside cases. This is retrospective retrieval on an exposed panel. It can use other cases' diagnostic results, so it must remain outside the policy. No temporal or out-of-sample learning claim is warranted. All twelve proposals previously failed the gates, leaving no successful examples for this panel.

## Findings

All 24 restricted games reached the numerical tolerance. Across twelve openings, control used 2368 iterations and trial used 3200. Nine openings retrieved related examples. The regression suite preserves the original risk checks. The prior performance result remains unchanged. No new performance trials were run.

## Design references

- [Simultaneous move search](https://proceedings.neurips.cc/paper/2013/hash/1579779b98ce9edb98dd85606f2c119d-Abstract.html) and [OpenSpiel](https://github.com/google-deepmind/open_spiel) for regret matching and best-response checks.
- [Information set search](https://eprints.whiterose.ac.uk/id/eprint/75048/1/CowlingPowleyWhitehouse2012.pdf) for shared decisions under hidden information.
- [ExpeL](https://github.com/LeapLabTHU/ExpeL) and [case-based reasoning](https://www.cs.auckland.ac.nz/research/groups/ai-cbr/classroom/cbr-review.html) for contrastive review.
- [CheckList](https://aclanthology.org/2020.acl-main.442/) for invariance and focused failure tests.
