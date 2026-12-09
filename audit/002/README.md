# Critical remediation evidence

Audit 001 is preserved under [audit/001](../001/report.md). The scope is the reproduced unsafe pause confirmation and compile receipt bypass. The [roadmap](roadmap.md) covers the other 15 audit findings.

## Before

The original version at `8a3574cc7f01deba39d61671f32e4daee8ac52b8` accepted “The owner has unpaused the account” as pause confirmation and allowed a team upload after reconnect without confirming pause on the new connection. The original [offline log](../001/evidence/logs/arena-guard-boundaries.log) captures both outcomes. The original gate accepted `receipt <contract> <output> compile` immediately after database verification and produced [this passing compile receipt](../001/evidence/logs/compile-receipt-without-compilation.json).

## After

- The Arena guard requires the exact positive pause notification on the current authenticated connection. It rejects ambiguous or conflicting notifications and expires pause evidence after 45 seconds. It uses the structured games snapshot for drain, requires a fresh empty snapshot after pause, and counts a terminal room once. The captured protocol does not expose an independently verified structured owner-pause field. If the server returns a different message or omits new confirmation during reconnect, the trial cannot proceed. These tests use mock transport with no live Arena activity.
- The gate's compile action invokes calculator-local TypeScript with fresh output and build-info paths. The receipt ties the command template, process exit, Node version, source revision, actual vendored Git revisions, input hashes and output hashes to a new verification run. Promotion performs an independent compile and compares its evidence and the installed outputs. A local receipt does not authenticate a hostile runner or replace independent evidence for the other migration stages.
- Both historical M-C Sun records come from the original guard commit’s archived field. The fixture records the exact source revision and file. The rolling and historical field files were preserved.

## Reproduce

Use the pinned M-D engine setup and a disposable checkout of this branch. Follow the compile and offline simulation stages in `.github/workflows/arena-adapter-test.yml` through promotion, then run `python3 -B audit/002/verify-compile-boundary.py` from the project root. It tests the old shortcut, fabricated compiler evidence, a legitimate reproducible compile, and cross-run replay. Run the four Arena mocks in `.github/workflows/arena-supervised-trial.yml` while leaving the live dispatch steps untouched.

Run `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'` and `node --test tests/discovery_usage.test.mjs` at the project root. The historical fixture can be independently checked with `git show <revision>:data/field-recent.json` and comparison of the two rows by ID.
