# Assignment 002 addendum

The baseline is merge commit `31efeb7` from PR #55. [Original evidence](../../001/report.md) and [first remediation evidence](../README.md) are retained as archived. [Before evidence](before.log) records reproduction against the merged behavior.

## Arena

The supervised client admits one room for the entire trial. The owner still controls matchmaking and must verify pause and outstanding games. The client refuses additional rooms, accounts for a terminal result once, and ignores replayed terminal packets. Initial authorization requires fresh authenticated pause evidence and an empty structured search snapshot before uploading a team. A reconnect after authorization can drain only the known room and cannot upload or authorize a new team. No known room means the reconnect can observe state only.

The clock is monotonic. Initial authorization is bounded by two minutes, the entire authorized trial by fifteen minutes from its first connection, and the connection budget by four attempts total. Individual authentication attempts are bounded by 45 seconds. Exhaustion is a failed trial with operator handoff. These are conservative offline bounds selected for this remediation. Server pause, reconnection behavior and actual matchmaking were not exercised.

Reproduce with the four offline Arena entry points from `.github/workflows/arena-supervised-trial.yml`. The guard test injects a monotonic clock and requests overlapping rooms, unknown rooms, duplicate terminal history, stale pause and an authenticated drain.

## Migration and historical regression

Use `.github/workflows/arena-adapter-test.yml` through the offline compile, regression, changes, battle and promote stages. Then run `python3 -B audit/002/addendum/verify-boundaries.py` from the prepared repository. The runner rejects direct result receipt stamping. Its receipts bind raw result hashes to a verification run and the preceding receipts. Promotion revalidates exact case IDs, seed and engine identity for both raw oracles, and policy outcomes against the per-battle records. Native action telemetry counts every Showdown choice attempt independently of the engine's fallback summary, with rejections and defaults tracked separately. The hashes detect changed evidence under a trusted runner. They provide no external attestation.

The original two M-C sheets were restored from historical Git by PR #55. This addendum verifies pinned provenance, identities, regulation and completeness. Run `python3 -B -m unittest discover -s tests -p 'test_final_sun_guard.py'` and compare both records byte-for-byte at the parsed-object level to their source rows in `git show c53f3da:data/field-recent.json`. The rolling field was not touched.

## Follow-on work

The four [isolated work packages](work-packages/README.md) describe dependencies and parallel work, including the separate measured competitive and legal exploration tracks and the directed pair eligibility rule.
